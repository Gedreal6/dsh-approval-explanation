# dsh-approval-explanation

`@local/approval-explanation` —

A DeepSeek Harness Host and Web settings bundle that forces every permission dialog to carry 【目的】【怎么做】【风险】 explanations. See [docs/DETAIL.md](docs/DETAIL.md) (English) and [docs/DETAIL.zh.md](docs/DETAIL.zh.md) (中文) for behavior and limitations.

Install with `plugin_manager install_bundle` pointing at this directory; no build step, dependencies, or install scripts are required.

## Graphical switch

Open **Settings → Approval explanation guard** (中文：**设置 → 审批说明守卫**) and turn on **Reject incomplete requests and ask the agent for details**. It is off by default. Saving uses the official DSH settings editor and immediately affects future requests across the current profile, without changing an approval already displayed. Loading, saving, read-only and failed/refused-write states are shown. No agent tool is provided to weaken this protection.

Updating an already installed bundle can require restarting DSH before this new page appears; follow Plugin Manager's application result and refresh the page afterwards.

## Optional rejection mode

The plugin configuration accepts `onMissing: placeholder | reject` and defaults to `placeholder` (existing display-only behavior). Set `onMissing: reject` to reject missing, empty or known-placeholder fields and queue plugin-attributed feedback asking the agent to supply the details. Complete requests still require the normal approval answerer; nothing is automatically approved.

The default is explicit in `cordis.patch.yml`. Existing profile overrides may take precedence. Reload the Host plugin or restart DSH after source changes; no installed profile is modified by this repository edit.

Run local regression tests with `node index.test.js` when the DSH schema package is resolvable. For a linked Desktop installation whose Host lives in ASAR, run `ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" index.test.js` from this directory in the DSH shell environment; see the detail pages for prerequisites.
