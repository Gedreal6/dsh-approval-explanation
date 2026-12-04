# Approval explanation guard

Checks 【目的】 (purpose), 【怎么做】 (how), and 【风险】 (risk) at the DeepSeek Harness approval seam, and injects a corresponding system-prompt rule. This plugin never grants permission.

## Modes

- `onMissing: placeholder` (default): preserves the original reason, appends explicit placeholders for missing markers, enriches `reason` and localized `displayReason`, and delegates to the existing approval answerer. It does not automatically reject requests.
- `onMissing: reject` (opt-in): checks the original approval reason. Missing, empty or known-placeholder sections cause an immediate `rejected` result without an approval dialog. A plugin-generated message queues instructions for the requesting agent's next step and lists the missing fields. It explicitly identifies itself as automatic plugin feedback, not a human rejection.

Complete requests still go to the configured answerer, never straight to approval. Feedback asks the agent to include all three fields in the actual tool approval-reason parameter, not only conversational text. It permits a corrected request only if the operation still matches the user's original request and the user has not asked to stop. It forbids unchanged retries or bypassing approval.

## Graphical switch

Open **Settings → Approval explanation guard** and toggle **Reject incomplete requests and ask the agent for details**. It is off by default. Accepted changes persist through DSH's official settings editor and immediately affect future requests across this profile; a pending approval is not changed. The switch reflects accepted Host state, disables while saving or read-only, and reports failed or refused writes. It does not expose an agent tool that can weaken this protection.

After adding the Client module or updating plugin source, follow Plugin Manager's application result: a restart-required update needs a DSH restart, then a page refresh. This is separate from changing the switch after the new version is loaded.

## Configuration

The bundle's `cordis.patch.yml` defaults to:

```yaml
config:
  onMissing: placeholder
```

Use `onMissing: reject` to opt in; switch back to `placeholder` to restore display-only enrichment. `apply` validates this value at activation; unsupported values fail activation. An existing profile configuration or override may take precedence over this template: editing the workspace template alone does not guarantee that installed configuration changes. Reload the Host plugin or restart DSH after source updates; editing this repository does not restart the application.

## Scope and limitations

- Rejection checks the original `reason`. Only a null or absent reason falls back to `displayReason.zh`, then `displayReason.en`. It recognizes headings in the plugin's eight supported locales and does not count added display placeholders as supplied information.
- Validation covers structure and known placeholders, not truthfulness, sufficiency or relevance. Human review remains necessary.
- The `approval/asked` audit event is written before the listener, retaining the original reason. The later decision records `rejected`. The tool may show its generic human-rejection error; the separately injected feedback identifies the actual source.
- Approval policy `never` rejects before the listener, so no plugin feedback can be queued in that case.
- Injected feedback cannot guarantee model compliance, and cancellation can discard queued messages. Validation or injection errors in rejection mode still reject the request; they never fall back to allowing it.
- Already cancelled requests return `cancelled` without retry guidance. No approval policy or permission setting is modified.

## Local tests

Run `node index.test.js` when the Host schema dependency is resolvable. For a linked Desktop bundle that uses the schema inside ASAR, use `ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" index.test.js` from the plugin directory in the DSH environment. Tests cover the real schema's default and volatile reference, live mode changes, default behavior, rejection and feedback, empty and placeholder fields, complete-request delegation, fail-closed errors and configuration validation. They do not execute privileged operations.
