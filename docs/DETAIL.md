# Approval explanation guard

DeepSeek Harness permission dialogs often show only the tool name and a terse reason. A long-term-memory note in `AGENTS.md` asks the agent to state 【目的】【怎么做】【风险】, but the model does not always comply. This plugin enforces the format in code, at the approval seam.

## What it does

- Injects a system-prompt section telling the agent to include all three items whenever it requests approval.
- Prepends an `approval/request` listener that rewrites the request **in place** before the client UI answerer sees it:
  - If the request already contains all three markers, it is kept verbatim.
  - Otherwise the original text is preserved as context and each missing item is appended as `【目的/怎么做/风险】未提供（请向发起方确认）`.
  - Both `reason` and all localized `displayReason` values (en/zh/ja/es/fr/de/ru/pt) are covered.
- Always delegates via `next()` — the plugin never grants or rejects a request itself. Real approval decisions still come from the configured answerers.

## Limitations

- The `approval/asked` audit event is appended **before** the listener runs, so the session log retains the original reason; only the dialog shown to the user is enriched.
- Requests under approval policy `never` are rejected before any listener runs; no dialog is shown in that case.
- Missing information is filled with an explicit placeholder, not invented. The user should treat any `未提供（请向发起方确认）` field as a signal to ask the agent for details before approving.
