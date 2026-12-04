import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, Config } from './index.js'

const complete = '【目的】检查插件状态【怎么做】只读取插件清单【风险】仅显示元数据，不修改配置，可以取消'

function mount(config) {
  const state = { next: 0, messages: [], prompts: [] }
  const ctx = {
    inject(dependencies, callback) {
      if (dependencies[0] === 'settings') return
      assert.deepEqual(dependencies, ['systemPrompt'])
      callback({
        systemPrompt: { section(section) { state.prompts.push(section.text); return () => {} } },
        effect() {},
      })
    },
    on(event, handler, options) {
      assert.equal(event, 'approval/request')
      assert.equal(options.prepend, true)
      state.handler = handler
    },
  }
  apply(ctx, config)
  state.request = (overrides = {}) => ({
    toolName: 'example', reason: complete,
    agent: { inject(message) { state.messages.push(message) } },
    ...overrides,
  })
  state.run = (request) => state.handler(request, () => { state.next++; return 'allowed-once' })
  return state
}

test('real Config defaults off, exposes a volatile enum and rejects invalid values', () => {
  const defaults = Config({})
  assert.equal(defaults.onMissing.get(), 'placeholder')
  assert.equal(Config({ onMissing: 'reject' }).onMissing.get(), 'reject')
  assert.equal(Config.dict.onMissing.meta.volatile, true)
  assert.throws(() => Config({ onMissing: 'invalid' }), /expected/)
})

test('real schema references are consumed by the approval handler', () => {
  const state = mount(Config({ onMissing: 'reject' }))
  assert.equal(state.run(state.request({ reason: 'short' })), 'rejected')
})

test('omitted config and explicit placeholder preserve existing delegation', () => {
  for (const config of [undefined, {}, { onMissing: 'placeholder' }]) {
    const state = mount(config)
    const request = state.request({ reason: 'short reason', displayReason: { en: 'Reason' } })
    assert.equal(state.run(request), 'allowed-once')
    assert.equal(state.next, 1)
    assert.deepEqual(state.messages, [])
    for (const label of ['【目的】', '【怎么做】', '【风险】']) assert.ok(request.reason.includes(label))
    assert.ok(request.reason.includes('未提供（请向发起方确认）'))
    assert.ok(request.displayReason.en.includes('Not provided — ask the requester'))
  }
})

test('reject denies missing information without consulting the answerer', () => {
  const state = mount({ onMissing: 'reject' })
  const request = state.request({ reason: '【目的】检查状态' })
  assert.equal(state.run(request), 'rejected')
  assert.equal(state.next, 0)
  assert.equal(request.reason, '【目的】检查状态')
  assert.equal(state.messages.length, 1)
  const [message] = state.messages
  assert.match(message.id, /^[0-9a-f-]{36}$/)
  assert.equal(message.role, 'user')
  assert.deepEqual(message.source, { kind: 'user-approval' })
  assert.ok(Object.isFrozen(message))
  assert.ok(Object.isFrozen(message.content))
  assert.match(message.content[0].text, /插件自动反馈，并非用户手动拒绝/)
  assert.match(message.content[0].text, /字段：【怎么做】、【风险】/)
  assert.match(message.content[0].text, /实际审批理由参数/)
  assert.match(message.content[0].text, /不要绕过审批/)
  assert.match(state.prompts[0], /开启拒绝模式/)
})

test('empty, whitespace-only and placeholder sections are missing', () => {
  for (const reason of [
    '', undefined, null,
    '【目的】【怎么做】【风险】',
    '【目的】 ： ｜ 【怎么做】 \n 【风险】 ; ',
    '【目的】未提供（请向发起方确认）【怎么做】读取清单【风险】只读',
    '【Purpose】Not provided — ask the requester【How】Read data【Risk】Read-only',
  ]) {
    const state = mount({ onMissing: 'reject' })
    assert.equal(state.run(state.request({ reason })), 'rejected', String(reason))
    assert.equal(state.next, 0)
    assert.equal(state.messages.length, 1)
  }
})

test('complete Chinese and localized requests still require the real answerer', () => {
  for (const reason of [complete, '【Purpose】Inspect state【How】Read plugin metadata【Risk】Read-only; no changes']) {
    const state = mount({ onMissing: 'reject' })
    assert.equal(state.run(state.request({ reason })), 'allowed-once')
    assert.equal(state.next, 1)
    assert.equal(state.messages.length, 0)
  }
})

test('displayReason is only a fallback when reason is absent', () => {
  const state = mount({ onMissing: 'reject' })
  assert.equal(state.run(state.request({ reason: undefined, displayReason: { zh: complete } })), 'allowed-once')
  assert.equal(state.run(state.request({ reason: 'short reason', displayReason: { zh: complete } })), 'rejected')
})

test('a rejected request can be corrected; each rejection gets a distinct message', () => {
  const state = mount({ onMissing: 'reject' })
  assert.equal(state.run(state.request({ reason: 'incomplete' })), 'rejected')
  assert.equal(state.run(state.request({ reason: 'incomplete' })), 'rejected')
  assert.notEqual(state.messages[0].id, state.messages[1].id)
  assert.equal(state.run(state.request()), 'allowed-once')
  assert.equal(state.next, 1)
})

test('injection failure and malformed input fail closed', () => {
  for (const request of [
    { toolName: 'example', reason: '', agent: { inject() { throw new Error('inbox unavailable') } } },
    { toolName: 'example', reason: '', agent: {} },
    { toolName: 'example', reason: { toString() { throw new Error('invalid') } } },
  ]) {
    const state = mount({ onMissing: 'reject' })
    assert.equal(state.run(request), 'rejected')
    assert.equal(state.next, 0)
  }
})

test('cancelled requests do not receive retry reminders', () => {
  const state = mount({ onMissing: 'reject' })
  assert.equal(state.run(state.request({ reason: '', signal: AbortSignal.abort() })), 'cancelled')
  assert.equal(state.messages.length, 0)
  assert.equal(state.next, 0)
})

test('live settings take effect on the next approval without remounting', () => {
  let value = 'placeholder'
  const state = mount({ onMissing: { get: () => value } })
  assert.equal(state.run(state.request({ reason: 'short' })), 'allowed-once')
  value = 'reject'
  assert.equal(state.run(state.request({ reason: 'short' })), 'rejected')
  value = 'placeholder'
  assert.equal(state.run(state.request({ reason: 'short' })), 'allowed-once')
  assert.equal(state.messages.length, 1)
})

test('invalid configuration fails activation instead of silently disabling rejection', () => {
  for (const onMissing of ['typo', true, 1]) {
    assert.throws(() => mount({ onMissing }), /onMissing must be/)
  }
})
