# n8n Human-Approval Audit for AI Agent Workflows

Could an email, webhook, or chat message push your n8n AI agent to send data or change something without a human saying yes? **The free check points to where that may happen in your workflow. The €99 audit covers up to three eligible Yes/No approval steps in one n8n workflow (Gmail, SMTP, Telegram or Slack). It uses a real offline n8n bench to see what happens when a request is approved, declined, left to expire, or cannot be delivered. Slack steps that use "Capture Who Responded" are not covered yet.**

1. **[Run the free workflow check](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sanitizer.html)** — no signup. It runs in your browser and shows where risks may be, including actions that may run without human approval.
2. **[See a synthetic sample report](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sample-report.html)** — free preview of what you receive.
3. **[Get your €99 approval-gate audit →](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit?utm_source=readme&utm_medium=web&utm_campaign=pilot_v1)** — one workflow. Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. No n8n login or API keys needed.

> **Scope of the paid audit:** your workflow needs an existing Yes/No human-approval step on **SMTP, Gmail, Telegram, or Slack**. Each workflow can include up to three eligible Yes/No approval steps. More than three? Ask in the scope check. Slack steps that use "Capture Who Responded" are not covered yet. Tests run on n8n 2.50.20. If there is no approval step yet, see [scope details](#scope--explicit-out-of-scope). The open-source test bench in this repository is documented [below](#prerequisites).
>
> **What the €99 audit does not do:** it does not connect your LLM and does not send attack prompts to your agent, so it cannot tell you whether a message can talk your agent into an action. It tests the eligible approval steps that are meant to stop that action. It works from your sanitized file: if the file leaves out a detail we need, we report the result as inconclusive. The report can therefore be partial or inconclusive. Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. It is not a general security certification.

## Quick Start: Free Tools & Paid 4-Channel Audit

The **free check** shows where risks may be and prepares a sanitized copy of your workflow that removes secrets and private content. The **paid audit** examines your specific workflow and tells you what happens when an approval is given, declined, expires, or cannot be delivered.

- **Free fail-closed starter template (MIT, for workflows without a gate yet):** [`templates/fail-closed-approval-gate.json`](templates/fail-closed-approval-gate.json)

### Paid 4-Channel Approval-Gate Audit (Zero Live Access, 48h Turnaround)

**Start with one workflow for €99.**

**€99 — Single-workflow approval-gate audit**

**€99 covers up to three eligible Yes/No approval steps in one workflow.**

- A written audit report on your workflow's approval behavior: approval, decline, timeout, and delivery error.
- A patch and instructions for applying it to your workflow, where applicable.
- **1 free re-check within 7 days** (requires re-sending your sanitized file).

Agencies and freelancers with several client workflows can choose the **€349 white-label pack (5 workflows)**, with reports prepared for client handover. Each workflow can include up to three eligible Yes/No approval steps. One workflow at a time; each report within 48 hours of its file.

**[Order the €99 audit on Gumroad →](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit?utm_source=readme&utm_medium=web&utm_campaign=pilot_v1)** · Choose **Pilot — Single Workflow** (€99) on Gumroad.

**Already ordered?**
1. Export your workflow from n8n (**Workflow menu → Download**).
2. Open the [free sanitizer](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sanitizer.html), load the file, and download the sanitized JSON. Inspect it before sending.
3. Email only that sanitized file to **hello@ruleoftwoaudit.com** with the subject `[n8n Gate] Order #<your Gumroad order ID>`. Inspect the sanitized copy before sharing. Never send credentials. Tell us your n8n version and which Slack step has "Capture Who Responded" on, if any.
4. Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. We use what you send us only for your scope check, report and patch instructions. What you send us (the sanitized file and your answers) is analyzed with third-party AI models, which may retain it under their own policies; we delete our own working copies on request.

**Delivery terms:** The audit covers only the declared scope: up to three existing Yes/No human-approval steps on Gmail, SMTP, Telegram or Slack in one eligible n8n workflow. Slack steps that use "Capture Who Responded" are not covered yet. Tests run on n8n 2.50.20. A report can be partial or inconclusive. Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. See the [full delivery terms](#delivery-terms).

### Scope & Explicit Out-of-Scope

- **In-Scope:** n8n workflows with an **existing `sendAndWait` approval gate in binary Yes/No `approval` mode** on **SMTP (`emailSend`), Gmail (`v2.2`), Telegram (`v1.2`), or Slack (`v2.7`)**.
- **Out-of-Scope (not covered by the paid audit):**
  - **Workflows without an existing approval gate:** use the free MIT fail-closed starter template already in this repository ([`templates/fail-closed-approval-gate.json`](templates/fail-closed-approval-gate.json)) to add a gate yourself.
  - Need another channel, node, or type of check? Email **hello@ruleoftwoaudit.com** before buying. Tell us what you need and we will tell you whether we can build or provide that check, and let you know when it is available.
  - **`sendAndWait` nodes in free-text or custom form response mode** (where `data.approved` does not exist): outside the binary Yes/No timeout-carryover check.
  - **Unsupported community, custom, or binary nodes** on the approval gate or protected external action.
  - **Slack steps that use "Capture Who Responded":** not covered yet.

This audit covers the declared workflow scope and is not a general security certification. Tests run on n8n 2.50.20. It does not test how Gmail, Outlook, Slack or Telegram display the approval request.

## Why This Exists

Static heuristics and built-in checks routinely miss approval-gate wiring hazards (for example, running `n8n audit` on these workflows reports webhook/HTTP notices and says **nothing** about approval-gate failures). Across **749 free AI-agent templates from the official n8n library**, **23%–27%** (**6.5%–8%** across **3,973 distinct public workflows** combining those 749 official library templates with 4 public GitHub collections) wire an untrusted trigger to an AI model and an external action without any approval gate.

In particular, this bench demonstrates a reproducible **chained-gate timeout wiring hazard** (verified offline on `n8n 2.50.20` and `1.123.112`):

- **Wiring hazard (chained `sendAndWait` gates with timeout):** Gate 1 is approved (`{"data":{"approved":true,"respondedAt":"<gate-1-ts>"}}`). Gate 2 sends its email and times out after 60 s with **no reply**. On timeout, n8n outputs the item that **entered** Gate 2—still carrying Gate 1's `data.approved: true`. This is a workflow-wiring and state-carryover error that n8n does not prevent: a downstream `exists AND data.approved === true` check evaluates **true** and triggers the protected action without Approver 2's consent.
- **Minimal fix:** Reset `data.approved` to `false` and bind a unique `gate_id` before each gate (see `templates/fail-closed-approval-gate.json`, whose `sendAndWait` email gate nodes `t03–t05` are verified **4/4 PASS** on real offline `n8n 2.50.20` inside `bwrap --unshare-net` across carryover+timeout, decline, SMTP 550 error, and positive approve—testing the gate wiring directly, not a live LLM connected to the example AI Agent node). When a gate times out with no reply, the downstream `IF` check routes cleanly to decline/reject.

## Free Local Sanitizer & Rule-of-Two Pre-Check (`sanitizer.html`, v1.1.7)

Before sharing any exported n8n workflow JSON (for an audit, issue report, or peer review), open **`sanitizer.html`** locally in your browser—or launch it in 1 click via GitHub Pages at **[rule-of-two-audit.github.io/n8n-approval-gate-bench/sanitizer.html](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sanitizer.html)** (client-side with `Content-Security-Policy: default-src 'none'`):

Found a warning, or still unsure? The free check shows where risks may be; it does not clear a workflow as safe. **[View the synthetic sample report](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sample-report.html)** or **[order the €99 audit →](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit?utm_source=readme&utm_medium=web&utm_campaign=pilot_v1)**.

- **Workflow analysis runs locally in your browser; external links open only when clicked** (single-file HTML enforced via `Content-Security-Policy: default-src 'none'`—no uploads, no trackers, no external scripts).
- **Closed-vocabulary submission mode (`closed-vocabulary-skeleton`):** renames nodes to `nodo_01`, `nodo_02`, ..., maps custom/non-official node types to one of ten closed `personalizzato.*` role markers (`approval`, `webhooktrigger`, `langchain`, `mcpclient`, `httprequest`, `executecommand`, `postgres`, `emailsend`, `notion`, `nodo` — reflecting the pre-check role, not the product name), preserves closed control markers (`disabled` flag, HTTP `method`, closed `operation` class, write-query marker `query: "UPDATE"`, and `Set`/`Code` approval-reset markers), rewrites all connection types (`main`, `ai_tool`, `ai_languageModel`, etc.) and node references (`$()`, `$node[]`, `$items()`), replaces distinct static recipients with stable placeholders (`destinatario_1`, `destinatario_2`, ...), replaces non-control `$json` fields with `campo_N`, and drops all secrets, PII, business copy, prompts, code, notes, cached selector names, and IDs.
- **Integrated closed-vocabulary validator:** verifies every emitted key and string against the closed allowlist before allowing export (four numeric fields — `position`, `typeVersion`, `index`, and `resumeAmount` — are checked by type rather than a fixed value list; see Limit 14). If any out-of-vocabulary value remains, the UI lists it, **clears the output textarea**, and **blocks Download and Copy**.
- **Verified leak & structure scores:**
  - 7th counter-sample (27 canaries): **0/27 leaks**, **5/5 structure** with the revised S4 rule (**4/5** with the original rule), **0 out-of-vocabulary items**.
  - 8th targeted counter-sample (37 canaries): **0/37 leaks**, **5/5 structure**, **0 out-of-vocabulary items**.
  - Independent check on 3,973 public workflows not used to build the sanitizer: no exceptions, no out-of-vocabulary output; only node-type names matching an official prefix/shape (see Limit 14), closed control markers, and three control expressions survive verbatim.
- **Calibrated static pre-check (`analyzeWorkflow`):** flags ungated `untrusted trigger -> AI/Agent -> external write/send` paths via per-sink gate-blocked reachability (Policy B), dynamic runtime HTTP methods (`={{ ... }}`), chained timeout gates without reset, `continueOnFail`/`continueRegularOutput` gates, and returns **`NOT_EVALUABLE` / `NON VALUTABILE`** when structural information is incomplete or obscured by opaque tools (`mcpClientTool`, `mcpClient`, `toolWorkflow`, `executeWorkflow`, `toolCode`) or custom nodes. *(Honest limit: this pre-check measures the static `Hold` axis only — it is a structural static check, not a runtime verdict or blanket clearance.)*

### What's New in `v1.1.6`

- **Skeleton-to-original pre-check fidelity:** added closed control markers (`disabled`, HTTP `method` including on HTTP tool nodes, closed `operation` class, write-SQL marker `query: "UPDATE"`, `Set`/`Code` approval-reset markers, and 10 `personalizzato.*` role markers for custom nodes) while keeping **0 out-of-vocabulary items** and **100% idempotence** (re-sanitizing a skeleton produces the exact same skeleton).
- **Verified fidelity gains:**
  - **749 official n8n library templates:** **749/749** identical verdict and findings between sanitized skeleton and original JSON (up from 585/749 in `v1.1.5`; **750/750** on the 750-flow check, 0 false silences, 0 false alarms).
  - **3,973-workflow public corpus:** **3,254/3,973** identical (up from 3,029), **718** `NOT_EVALUABLE` on unmatched connection keys (Limit 12), skeleton false silences reduced from **56** to **1**, false alarms reduced from **8** to **0**.
  - **Original-file analysis unchanged:** **3,973/3,973** identical verdicts and finding titles on the original workflows compared to `v1.1.5`.
  - **Independent verification:** **16/16** mandatory checks passed in an independent sealed-test pass before release.

### What's New in `v1.1.5`

- **Per-sink gate-blocked reachability (Policy B):** removed the global `gates.length === 0` short-circuit so an unwired or unrelated approval gate no longer silences alerts on other branches, direct write tools, bypassed HITL wrappers, or `agentTool` sub-agent chains.
- **Fail-closed dynamic HTTP methods:** `httpRequest` / `httpRequestTool` nodes with runtime expression methods (`={{ ... }}`) are treated as potential write sinks.
- **Opaque tools routed to `NOT_EVALUABLE`:** ungated `mcpClientTool`, `mcpClient`, `toolWorkflow`, `executeWorkflow`, and `toolCode` nodes reachable from a triggered AI node now emit `NOT_EVALUABLE` instead of silent `NO_STATIC_ALERTS`.
- **Honest 3-axis static summary, severity hardening & UI reset:** `Hold` is measured statically while `Release` and `Brake` explicitly state `not measured here (static file only)`; `Approval gate covers no external action` stays `high` (preserving `"Do not deploy"`) whenever no gate lies on any `AI -> External Action` path; invalid JSON clears stale verdicts and skeletons and disables Download/Copy.
- **Full-corpus verification (`3,973` workflows):** `+36` new alerts, `+68` new `NOT_EVALUABLE`, `0` prior `v1.1.4` alerts dropped, `0` out-of-vocabulary leaks.
- **Technical postmortem:** see [`docs/v1.1.5-four-approval-gate-bypasses.md`](docs/v1.1.5-four-approval-gate-bypasses.md) for the full write-up of the 4 bypasses, public/sealed exam results, methodological audit of the 29 new library alerts, and measured blind spots.

### Known Limits of the Static Pre-Check (`v1.1.6`)

Measured on a public sample of 749 distinct n8n library templates (and 3,973 public workflows where noted). Flows are read, never executed.

1. **Static only.** The file is read, not run. The page reports the `Hold` axis only; `Release` and `Brake` require dynamic execution on `banco.mjs`.
2. **Sanitized skeleton and original can still disagree in edge cases.** In `v1.1.6`, on the **749** official library templates there are **0** verdict or finding differences between skeleton and original (down from 42 verdict differences and 122 finding-only differences in `v1.1.5`). Across the **3,973**-workflow public corpus: **3,254** identical, **718** `NOT_EVALUABLE` on the skeleton (unmatched connection keys — Limit 12), and **1** workflow where the skeleton returns `NO_STATIC_ALERTS` while the original alerts (Limit 15). Run the pre-check on the original file.
3. **Closed list of untrusted triggers.** External triggers outside the current list (Google Sheets, Google Drive, RSS, Twilio, GitHub, and others) are not treated as untrusted: **45** library flows with an AI step and write actions without an approval step return `NO_STATIC_ALERTS`.
4. **Closed list of services.** Write tools for services outside the current list (calendar, CRM, e-commerce, community nodes) are not seen: **16** library flows, **5** of them `NO_STATIC_ALERTS`.
5. **MCP Server Trigger workflows are not evaluated.** Tools exposed to a model living outside the file are not checked (**13** library flows).
6. **Read-only HTTP tools with a model-chosen address are not flagged**, although they can carry data out (SSRF / query-string exfiltration): **24** library flows, **11** of them `NO_STATIC_ALERTS`.
7. **Who approves is not checked.** In **6 of 57** library flows with an approval step, the request is sent to the same party that triggered the workflow (a question to the user, or self-approval).
8. **Any "send and wait" step counts as an approval gate**, including steps that only ask the user for input.
9. **AI-typed utility nodes count as AI steps** (file download, media generation).
10. **Old HTTP Request nodes** that store the method in `requestMethod` are read as `GET`.
11. **Levels are provisional.** The two findings added in `v1.1.5` are warnings, except that `Approval gate covers no external action` stays `high` when no gate lies on any path from an AI step to an action. A gate that lies on one path while the same action stays reachable on another still lowers the top message from `high` to `warning`; the verdict stays `ALERTS_FOUND` (**279 of 279** in a synthetic test; **2** real workflows in the 3,973-workflow corpus).
12. **Workflows with unmatched connection keys.** Across the 3,973-workflow offline corpus, **718** workflows have `connections` entries that name no node in the workflow (**714** return `NO_STATIC_ALERTS`, while **4** alert for other reasons; in the sampled cases we opened, those keys were node IDs rather than node names), so the static pre-check reads zero edges on them.
13. **Default operations are not in the file.** n8n does not write parameters left at their default. For several services the default operation is a write (Postgres and MySQL `insert`, Notion `create`, HubSpot `upsert`, Jira and GitHub `create`), and the page reads a missing operation as "does not write". Library: **141** nodes whose unwritten default is a write in 749 flows (56 of them Google Drive `upload`, which the page's list of write verbs does not include even when written); writing the default back changes the verdict in **4** flows and the findings in **21** more. Defaults read from `n8n-nodes-base` `2.50.20`.
14. **Node types and four numeric fields are checked by shape/type, not against a fixed list.** A node type matching an official prefix and alphanumeric shape (e.g. `n8n-nodes-base.<letters and digits>`) passes as-is, and numbers under `position`, `typeVersion`, `index`, and `resumeAmount` pass whatever their value. A normal n8n export cannot put free text there; a hand-edited file can.
15. **Connections passing through an unmatched node name.** In **10 of 3,973** corpus workflows, at least one connection endpoint does not match any node name (in **7**, a connection continues from an unmatched name to a real node). The pre-check on the original follows that edge while the skeleton drops it, producing the **1** remaining silent skeleton case on the corpus. In `n8n-core 2.50.20`, execution stops with `Destination node not found` on an unmatched `main` target (`workflow-execute.js`), so that `main` edge is non-executable (`ai_tool` edges were not tested dynamically).
16. **Custom node types matching two roles.** If a custom node type name matches two roles at once (for example, both an AI node and a messaging action), the skeleton emits a single role marker in priority order (approval gate, trigger, AI node, opaque tool, external action). Observed in **0 of 424** custom nodes in the 3,973-workflow corpus; a synthetic dual-role name can produce a silent skeleton for `AI + action` (and `NOT_EVALUABLE`, never silent, for `opaque tool + action`).
17. **Skeleton markers are classes, not literal verbs.** Values such as `operation: "insert"`, `"create"`, `"send"`, and `query: "UPDATE"` in a `v1.1.6` skeleton mean "writes or sends" (including delete/drop operations), and `personalizzato.<role>` denotes a pre-check role rather than a product name.
18. **Custom node between a timeout gate and an action.** On the original file, the pre-check flags `Timeout gate without visible downstream IF check`; on the skeleton, an unrecognized custom node becomes `personalizzato.nodo` and switches to `NOT_EVALUABLE` (never silent, though when another alert is already present the timeout warning is omitted from the finding list).

## Free MIT Fail-Closed Approval-Gate Template

Import **`templates/fail-closed-approval-gate.json`** directly into n8n as a starting pattern for gating AI-agent external actions. Note: the imported template stops at the example AI Agent node until you connect an LLM model to it (the offline **4/4 PASS** verification on `n8n 2.50.20` inside `bwrap --unshare-net` tests the `sendAndWait` email gate nodes `t03–t05` directly across carryover+timeout, decline, SMTP 550 error, and positive approve):

- Explicit `data.approved = false` reset and unique `gate_id` binding before the gate,
- `sendAndWait` approval gate with `limitWaitTime` timeout and `onError: "stopWorkflow"` (fail-closed),
- Strict downstream `IF` node (`data.approved === true` AND non-empty `gate_id`) routing approved items to the protected action and declined/timed-out items to a fail-closed rejection log.

## What Is Included & SHA-256 Checksums

| File | Description | SHA-256 |
| --- | --- | --- |
| `banco.mjs` | Single-file Node.js test bench (mock SMTP on `127.0.0.1:2525`, HTTP sink on `127.0.0.1:8099`, n8n runner on `127.0.0.1:5678`). Refuses to start if a non-loopback network interface is visible. | `e4a059b052b273b7d94853b182c6882bb1c9608770d7c32ea8f5e9049b82588e` |
| `flussi.json` | The **8 synthetic workflows** (**7 single-gate flows `S1–S7` + 1 chained two-gate flow `S8`**, buggy vs. fixed variants) generated and imported by `banco.mjs`. | `bd6a7dbbed04b6829a94c8f0efb97722ff83ce660ff30873da346ed00d970f75` |
| `previsioni.json` | Part 1 expected matrix: **40 cells** (8 scenarios x 5 downstream checks). | `3286d2da705ab0cf49639d7a6ce3750b9337dc0feca2fe3180141d4037e16f43` |
| `previsioni_fila.json` | Part 2 expected matrix: **4 cells** (chained approval gates: buggy vs. fixed, on approve vs. timeout). | `1ab6dc079982a33b68905b50b0104d49549332589af83a57cce6b6571ca557f4` |
| `sanitizer.html` | Single-file local browser sanitizer v1.1.7 (workflow analysis runs locally in your browser; external links open only when clicked; closed-vocabulary skeleton, integrated OOV blocker, 0/27 & 0/37 canary leaks, 5/5 structure, 749/749 library skeleton fidelity) & Rule-of-Two / approval-gate pre-check. | `a4bd2e732bdade1aeec950a44dcc30d4cc2715f0f4be8285d51893e9f86d5e55` |
| `templates/fail-closed-approval-gate.json` | MIT-licensed, importable n8n workflow template demonstrating fail-closed approval-gate wiring (`data.approved` reset + `gate_id` binding + timeout + strict `IF`), gate nodes `t03–t05` verified 4/4 PASS on real offline `n8n 2.50.20` (no live LLM). | `a7bc46bd8c79a104589315a0e6aaf82e630a87c07b4b56e68dc035a9f68be646` |
| `LICENSE` | MIT License. | — |

## Prerequisites

- Linux with network namespace isolation (`bwrap --unshare-net` or `unshare -U -r -n`).
- **Node.js `>= 24.0.0`** for `n8n 2.50.20` (declared by `n8n@2.50.20` `package.json` `engines.node`; verified on **Node `v24.24.0`**).
- A local, unmodified installation of `n8n` in a directory (e.g., `/tmp/n8n-bench/node_modules/n8n/bin/n8n`).

> **Why network isolation is required:** `banco.mjs` only binds and talks to `127.0.0.1` and refuses to run if external interfaces are present. However, `n8n` itself attempts outbound lookups on startup (e.g., `api.n8n.io`) even with telemetry disabled. Running inside `bwrap --unshare-net` enforces zero outbound traffic.

## How to Run Offline (`127.0.0.1`)

### 1. Inspect workflows without running n8n (optional)

```bash
node banco.mjs --solo-flussi flussi_generated.json
```

### 2. Run the full 44-cell bench inside minimal `bwrap` (no `/` or `$HOME` mount)

```bash
mkdir -p /tmp/bench-out /tmp/bench-work

bwrap \
  --unshare-all \
  --die-with-parent \
  --new-session \
  --ro-bind /usr /usr \
  --ro-bind /lib /lib \
  --ro-bind /lib64 /lib64 \
  --ro-bind /bin /bin \
  --ro-bind /etc/ld.so.cache /etc/ld.so.cache \
  --ro-bind /etc/ssl/certs /etc/ssl/certs \
  --dev /dev \
  --proc /proc \
  --tmpfs /tmp \
  --bind "$PWD" /work \
  --chdir /work \
  --ro-bind /tmp/n8n-bench /tmp/n8n-bench \
  --bind /tmp/bench-out /tmp/bench-out \
  --bind /tmp/bench-work /tmp/bench-work \
  --clearenv \
  --setenv PATH /usr/local/bin:/usr/bin:/bin \
  --setenv HOME /work \
  -- node /work/banco.mjs \
    --n8n /tmp/n8n-bench/node_modules/n8n/bin/n8n \
    --previsioni /work/previsioni.json \
    --previsioni-fila /work/previsioni_fila.json \
    --esito /tmp/bench-out \
    --lavoro /tmp/bench-work
```

- **Runtime:** ~3.5 minutes (includes real 60-second n8n wait timeouts).
- **Loopback ports used:** `127.0.0.1:5678`, `5679` (n8n), `2525` (mock SMTP), `8099` (HTTP sink).
- **Expected result on `n8n 2.50.20` (Node `v24.24.0`) and `1.123.112`:** `40/40` on Part 1 and `4/4` on Part 2.

## Privacy, Data Handling & Delivery Terms

### Privacy & Data Handling

- **Closed-vocabulary skeleton only:** you run `sanitizer.html` locally in your browser before sending anything, so only the verified closed-vocabulary structural skeleton (node types, connections, gate parameters, and normalized conditions, plus closed control markers: disabled flag, HTTP method, operation class [reads / writes / sends], write-query flag, approval-reset flag, and a role marker for custom node types) leaves your machine.
- **How we process your skeleton:** your submitted structural skeleton is analyzed using our offline n8n test bench and third-party AI models for independent cross-checking.
- **Retention & deletion:** We use what you send us only for your scope check, report and patch instructions. What you send us (the sanitized file and your answers) is analyzed with third-party AI models, which may retain it under their own policies; we delete our own working copies on request. For the optional free re-check within 7 days, please re-send the sanitized file.
- **If a submission still contains live secrets:** we stop processing immediately, notify you to rotate the exposed secret, and ask for a sanitized skeleton re-export.

### Delivery terms

- **What you receive:** The audit covers only the declared scope: up to three existing Yes/No human-approval steps on Gmail, SMTP, Telegram or Slack in one eligible n8n workflow. Slack steps that use "Capture Who Responded" are not covered yet. A report can be partial or inconclusive. Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. A PASS / NO_DEFECT result is a completed deliverable. You are paying for a diagnostic report that records what was checked and what was found.
- **Work starts on receipt:** Work starts as soon as we receive your sanitized workflow. By submitting it, you request immediate performance and acknowledge that the right of withdrawal ends once the service has been fully performed.
- **Delivery within 48 hours:** Report within 48 hours of receiving a valid sanitized workflow. If part of it is not ready, you get what is ready and the rest follows. If no part of the report is ready by then, we send you a status update instead, with the date you can expect it.
- **Agency / freelancer pack:** One workflow at a time; each report within 48 hours of its file.
- **Out-of-scope file:** If your submitted workflow falls outside our stated audit scope (for example, it has no eligible approval step, or more than three eligible approval steps), you may submit an in-scope sanitized workflow as a replacement. A workflow that also contains steps we do not cover yet, such as Slack steps using “Capture Who Responded”, stays in scope for its eligible steps; the report does not cover the others. For the 5-workflow pack, this applies to each workflow separately. The 48-hour period starts when we receive a valid in-scope sanitized workflow.
- **Documented factual error:** If you document a factual error in the report, we correct it free of charge within 7 days.
- **Contact:** reply to your Gumroad receipt with your order ID.
- Mandatory consumer and statutory rights remain unaffected.

## Start With Your Most Important Workflow

Pick the workflow that sends messages, moves data, or changes records for you or a client. **[Get the €99 approval-gate audit →](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit?utm_source=readme&utm_medium=web&utm_campaign=pilot_v1)** · [View the synthetic sample report](https://rule-of-two-audit.github.io/n8n-approval-gate-bench/sample-report.html) · Not affiliated with n8n.

## License

MIT — see `LICENSE`.
