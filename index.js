/**
 * @local/approval-explanation — Host plugin.
 *
 * Goal: every DSH permission dialog must show 【目的】【怎么做】【风险】 even when
 * the asking agent (or a guard/hook) supplied only a terse reason. Long-term
 * memory in AGENTS.md is advisory; this plugin enforces the format in code.
 *
 * Two layers:
 *   1. systemPrompt section — tells the agent to write the three items itself.
 *   2. approval/request waterfall listener (prepended) — rewrites the shared
 *      request in place before any answerer sees it, so the client UI card
 *      cannot render a dialog without the three labelled fields.
 *
 * By default the listener delegates via next(). Opt-in onMissing: 'reject'
 * rejects incomplete requests and queues an explicit plugin-generated reminder.
 */

import { randomUUID } from 'node:crypto'
export { Config } from './config.js'

function readMode(config) {
  // Loader supplies a live Volatile reference; direct callers may pass a scalar.
  const field = config.onMissing
  const mode = (typeof field?.get === 'function' ? field.get() : field) ?? 'placeholder'
  if (mode !== 'placeholder' && mode !== 'reject') {
    throw new TypeError('approval-explanation: onMissing must be "placeholder" or "reject"')
  }
  return mode
}

const MARKERS = ['【目的】', '【怎么做】', '【风险】']
const KINDS = ['purpose', 'how', 'risk']
const SECTION_NAME = 'approval-explanation:rule'

const PROMPT_RULE = [
  '权限请求说明格式（强制）：每当你发起任何需要用户批准/授权/提权的请求（write/edit 提权、plugin_manager、安装/卸载、危险命令等），',
  '必须在请求说明中明确写出三项，缺一不可：',
  '【目的】为什么做；',
  '【怎么做】怎么做；',
  '【风险】最坏结果、能否回退。',
  '这项要求由 approval-explanation 插件在审批弹窗处强制校验；缺失的字段会被插件替换为占位提示，用户可能因此拒绝授权。',
].join('\n')

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']

// Each field has a marker and a localized "missing" placeholder.
const LABELS = {
  purpose: {
    en: 'Purpose', zh: '目的', ja: '目的', es: 'Propósito',
    fr: 'Objectif', de: 'Zweck', ru: 'Цель', pt: 'Finalidade',
  },
  how: {
    en: 'How', zh: '怎么做', ja: '方法', es: 'Cómo',
    fr: 'Comment', de: 'Wie', ru: 'Как', pt: 'Como',
  },
  risk: {
    en: 'Risk', zh: '风险', ja: 'リスク', es: 'Riesgo',
    fr: 'Risque', de: 'Risiko', ru: 'Риск', pt: 'Risco',
  },
}

const MISSING = {
  en: 'Not provided — ask the requester',
  zh: '未提供（请向发起方确认）',
  ja: '未記載（依頼者に確認してください）',
  es: 'No proporcionado — pregunte al solicitante',
  fr: 'Non fourni — demandez au demandeur',
  de: 'Nicht angegeben — beim Anfragenden nachfragen',
  ru: 'Не указано — уточните у инициатора',
  pt: 'Não informado — pergunte ao solicitante',
}

function marker(locale, kind) {
  const label = LABELS[kind][locale] ?? LABELS[kind].en
  return `【${label}】`
}

function missingLine(locale, kind) {
  return `${marker(locale, kind)}${MISSING[locale] ?? MISSING.en}`
}

/**
 * Build the enforced three-field copy for one locale.
 * - If all three Chinese markers are present, keep the text verbatim.
 * - Otherwise preserve the original text as context and append each missing
 *   item using the LOCALE's marker + placeholder.
 * Returns null when there was no text to enrich.
 */
function compose(locale, original) {
  if (original === undefined || original === null) return null
  const text = String(original)
  if (MARKERS.every((m) => text.includes(m))) return text
  const parts = text.trim().length > 0 ? [text.trim()] : []
  for (const kind of KINDS) {
    if (!text.includes(marker(locale, kind)) && !text.includes(marker('zh', kind))) {
      parts.push(missingLine(locale, kind))
    }
  }
  // One line with separators: the approval card's CSS does not pre-wrap.
  return parts.join(' ｜ ')
}

function isRawObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Enrich an existing displayReason map in place (return a new object).
 * If there is no displayReason, return it unchanged — the UI then falls back
 * to `reason`, which is enriched separately and needs no duplicate copy.
 */
function enrichDisplayReason(original, reasonText) {
  if (!isRawObject(original)) return original
  const enSource = typeof original.en === 'string' ? original.en : reasonText
  const next = {}
  for (const locale of LOCALES) {
    const existing = typeof original[locale] === 'string' ? original[locale] : undefined
    next[locale] = compose(locale, existing ?? enSource) ?? ''
  }
  return next
}

// Validate supplied fields before compose() adds any display-only placeholders.
// This checks structure and known placeholders, not whether the prose is truthful.
function missingFields(req) {
  const source = req.reason ?? req.displayReason?.zh ?? req.displayReason?.en ?? ''
  const text = String(source)
  const headings = [...new Set(KINDS.flatMap((kind) =>
    LOCALES.map((locale) => marker(locale, kind))))]
  const sections = [...text.matchAll(new RegExp(headings.join('|'), 'g'))]
  return KINDS.filter((kind) => !sections.some((section, index) => {
    if (!LOCALES.some((locale) => section[0] === marker(locale, kind))) return false
    const end = sections[index + 1]?.index ?? text.length
    const value = text.slice(section.index + section[0].length, end)
      .replace(/^[\s:：|｜;；]+|[\s|｜;；]+$/g, '')
    return value.length > 0 && !Object.values(MISSING).some((placeholder) => value.includes(placeholder))
  }))
}

function requestDetails(req, missing) {
  const text = [
    '[approval-explanation 插件自动反馈，并非用户手动拒绝]',
    `工具 ${req.toolName ?? 'unknown'} 的本次审批请求因缺少有效说明而被拒绝，操作未获授权。`,
    `缺失、空白或仍为占位符的字段：${missing.map((kind) => marker('zh', kind)).join('、')}。`,
    '请先向用户说明【目的】为什么做；【怎么做】具体操作及涉及范围；【风险】最坏结果、能否回退。',
    '如果该操作仍符合用户原始请求且用户没有要求停止，可以在补齐全部三项后，通过原审批工具重新请求批准；必须把说明写入实际审批理由参数，而不只是对话正文。',
    '本次拒绝不代表授权；不要自动重试原样请求，不要绕过审批，不要更换工具或降低安全边界。',
  ].join('\n')
  // UserMessage is a structural runtime contract. Built-in crypto avoids a
  // Host-package import that cannot resolve from a dependency-free linked bundle.
  const content = Object.freeze([Object.freeze({ type: 'text', text })])
  req.agent.inject(Object.freeze({
    id: randomUUID(), role: 'user', content,
    source: Object.freeze({ kind: 'user-approval' }),
  }))
}

export function apply(ctx, config = {}) {
  readMode(config) // Validate direct callers as well as Loader's Config validation.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  // Layer 1: encourage the agent to comply at the source.
  ctx.inject(['systemPrompt'], (sctx) => {
    const dispose = sctx.systemPrompt.section({
      name: SECTION_NAME,
      order: 500,
      text: `${PROMPT_RULE}\n用户可在设置 → 审批说明守卫中开启拒绝模式：开启时，缺失、空白或仍为占位符的字段会导致本次审批被插件拒绝，并反馈补充说明要求。`,
    })
    sctx.effect(() => () => { if (dispose) dispose() }, 'approval-explanation: prompt section')
  })

  // Layer 2: enforce at the approval seam. prepend: true puts this listener
  // ahead of the client UI answerer (registered via remote.$on). The waterfall
  // reuses the same request object, so mutate in place before delegating.
  ctx.on('approval/request', (req, next) => {
    if (readMode(config) === 'reject') {
      if (req.signal?.aborted) return 'cancelled'
      // Fail closed on validation or injection errors. Never delegate an
      // incomplete request simply because the reminder could not be queued.
      try {
        const missing = missingFields(req)
        if (missing.length > 0) {
          requestDetails(req, missing)
          return 'rejected'
        }
      } catch {
        return 'rejected'
      }
    }
    try {
      // Even a request with no reason at all must show the three fields.
      const base = req.reason === undefined || req.reason === null
        ? `工具 ${req.toolName ?? 'unknown'} 请求批准`
        : String(req.reason)
      const reasonText = compose('zh', base)
      if (reasonText !== null && reasonText !== req.reason) req.reason = reasonText
      const enrichedDisplay = enrichDisplayReason(req.displayReason, reasonText ?? base)
      if (enrichedDisplay !== req.displayReason) req.displayReason = enrichedDisplay
    } catch {
      // Never break the approval chain: a malformed reason must still be asked.
    }
    return next()
  }, { prepend: true })
}
