/** Settings → Approval explanation guard. Uses only public Client services. */
window.__ModuleLoader__.load({
  id: '@local/approval-explanation',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'approval-explanation.settings'
    const ENTRY = 'approval-explanation'
    const en = {
      title: 'Approval explanation guard',
      description: 'Control what happens when an approval request lacks an explanation.',
      toggle: 'Reject incomplete requests and ask the agent for details',
      help: 'Off by default. When on, requests with missing, blank or placeholder Purpose, How or Risk fields are rejected before reaching the approval dialog. The agent is asked to complete them. Complete requests still require your normal approval.',
      scope: 'Applies immediately to future requests in every session of this profile. Does not change a request already being reviewed.',
      limitation: 'Checks field structure and known placeholders, not whether the explanation is truthful. Requests denied before the approval listener are unaffected.',
      enabled: 'On', disabled: 'Off', loading: 'Loading settings…',
      saving: 'Saving…', saved: 'Settings synced. The switch shows the current effective value.',
      error: 'Save failed or was refused, possibly because another window changed the settings. The switch follows the latest accepted value; check it and try again.',
      readonly: 'This profile’s settings are read-only. The switch cannot be changed here.',
      unavailable: 'Settings are unavailable. Reload the page after updating or restarting DSH.',
    }
    const zh = {
      title: '审批说明守卫',
      description: '设置审批请求缺少说明时的处理方式。',
      toggle: '缺少审批说明时自动拒绝并要求补充',
      help: '默认关闭。开启后，缺失、空白或仍为占位符的【目的】【怎么做】【风险】说明会使本次请求在弹窗前被拒绝，并通知 Agent 补充。说明完整的请求仍需正常审批，不会自动批准。',
      scope: '保存后立即影响当前 profile 所有会话的后续请求，不改变已经显示的审批。',
      limitation: '只检查字段结构和已知占位符，不判断说明是否真实；在审批监听器之前已被策略拒绝的请求不受影响。',
      enabled: '开启', disabled: '关闭', loading: '正在读取设置…',
      saving: '正在保存…', saved: '设置已同步，开关显示当前生效值。',
      error: '保存失败或被拒绝，可能有其他窗口修改了设置。开关以最近一次已接受的设置为准，请确认后重试。',
      readonly: '当前 profile 的设置为只读，无法在这里更改开关。',
      unavailable: '设置暂不可用，请在更新或重启 DSH 后刷新页面。',
    }
    const small = { margin: '6px 0 0', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' }

    function SettingsPage({ useSettings, setMode, t }) {
      const snapshot = useSettings(value => value)
      const [status, setStatus] = React.useState('idle')
      const saving = React.useRef(false)
      const ready = snapshot.status === 'ready' && snapshot.value !== undefined
      const enabled = snapshot.value?.onMissing === 'reject'
      const disabled = !ready || !snapshot.writable || status === 'saving'
      const labelId = React.useId()
      const helpId = React.useId()
      async function change(event) {
        if (saving.current || !ready || !snapshot.writable) return
        const next = event.target.checked ? 'reject' : 'placeholder'
        saving.current = true
        setStatus('saving')
        try {
          const accepted = await setMode(next, snapshot.revision)
          setStatus(accepted ? 'saved' : 'error')
        } catch {
          setStatus('error')
        } finally {
          saving.current = false
        }
      }
      return h('section', { style: { width: '100%', minWidth: 0 }, 'aria-busy': status === 'saving' },
        h('h2', { style: { margin: '0 0 8px', fontSize: 18, fontWeight: 600 } }, t('title')),
        h('p', { style: small }, t('description')),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '20px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' } },
          h('div', { style: { minWidth: 0 } },
            h('label', { id: labelId, htmlFor: `${labelId}-switch`, style: { fontSize: 14, lineHeight: '20px', cursor: disabled ? 'default' : 'pointer' } }, t('toggle')),
            h('p', { id: helpId, style: small }, t('help'))),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 } },
            h('span', { 'aria-hidden': true, style: { fontSize: 12 } }, ready ? t(enabled ? 'enabled' : 'disabled') : '…'),
            h('input', { id: `${labelId}-switch`, type: 'checkbox', role: 'switch', checked: enabled,
              'aria-checked': enabled, 'aria-labelledby': labelId, 'aria-describedby': helpId,
              disabled, onChange: change, style: { width: 18, height: 18, margin: 0 } }))),
        h('p', { role: status === 'error' ? 'alert' : 'status', 'aria-live': 'polite', style: { ...small, minHeight: 18 } },
          !ready ? t(snapshot.status === 'unavailable' ? 'unavailable' : 'loading')
            : status === 'error' ? t('error')
              : status === 'saving' ? t('saving')
                : !snapshot.writable ? t('readonly')
                  : status === 'saved' ? t('saved') : ''),
        h('p', { style: small }, t('scope')),
        h('p', { style: small }, t('limitation')))
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'approval-explanation: settings dictionaries')
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY)
        ctx.effect(() => ctx.configForms.whileServed([ENTRY], () =>
          ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: ENTRY, order: 85, label: () => t('title'), locale: NS,
            inject: () => ({ hooks: { settings: form },
              setMode: (mode, revision) => form.mutate([{ op: 'set', path: ['onMissing'], value: mode }], revision) }),
          }, SettingsPage))), 'approval-explanation: settings section')
      },
    }
  },
})
