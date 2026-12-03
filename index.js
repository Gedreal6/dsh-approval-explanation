/**
 * @local/approval-explanation — Host plugin.
 *
 * Goal: every DSH permission dialog must show 【目的】【影响】【风险】 even when
 * the asking agent (or a guard/hook) supplied only a terse reason. Long-term
 * memory in AGENTS.md is advisory; this plugin enforces the format in code.
 *
 * Two layers:
 *   1. systemPrompt section — tells the agent to write the three items itself.
 *   2. approval/request waterfall listener (prepended) — rewrites the shared
 *      request in place before any answerer sees it, so the client UI card
 *      cannot render a dialog without the three labelled fields.
 *
 * The listener never claims the decision: it always delegates via next().
 */

const MARKERS = ['【目的】', '【影响】', '【风险】']
const KINDS = ['purpose', 'impact', 'risk']
const SECTION_NAME = 'approval-explanation:rule'

const PROMPT_RULE = [
  '权限请求说明格式（强制）：每当你发起任何需要用户批准/授权/提权的请求（write/edit 提权、plugin_manager、安装/卸载、危险命令等），',
  '必须在请求说明中明确写出三项，缺一不可：',
  '【目的】这一步要做什么、为什么必须做；',
  '【影响】会改动哪些文件/目录/配置/系统状态、影响范围；',
  '【风险】最坏情况、能否回滚、是否涉及敏感数据或不可逆操作。',
  '这项要求由 approval-explanation 插件在审批弹窗处强制校验；缺失的字段会被插件替换为占位提示，用户可能因此拒绝授权。',
].join('\n')

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']

// Each field has a marker and a localized "missing" placeholder.
const LABELS = {
  purpose: {
    en: 'Purpose', zh: '目的', ja: '目的', es: 'Propósito',
    fr: 'Objectif', de: 'Zweck', ru: 'Цель', pt: 'Finalidade',
  },
  impact: {
    en: 'Impact', zh: '影响', ja: '影響', es: 'Impacto',
    fr: 'Impact', de: 'Auswirkung', ru: 'Влияние', pt: 'Impacto',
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

export function apply(ctx) {
  // Layer 1: encourage the agent to comply at the source.
  ctx.inject(['systemPrompt'], (sctx) => {
    const dispose = sctx.systemPrompt.section({
      name: SECTION_NAME,
      order: 500,
      text: PROMPT_RULE,
    })
    sctx.effect(() => () => { if (dispose) dispose() }, 'approval-explanation: prompt section')
  })

  // Layer 2: enforce at the approval seam. prepend: true puts this listener
  // ahead of the client UI answerer (registered via remote.$on). The waterfall
  // reuses the same request object, so mutate in place before delegating.
  ctx.on('approval/request', (req, next) => {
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
