# n8n Approval-Gate Test Bench (Offline, Real n8n + Mock SMTP)

A zero-dependency Node.js test bench (`banco.mjs`) that runs **real, unmodified n8n** completely offline on `127.0.0.1` with a local mock SMTP server and a local HTTP sink to verify what actually passes downstream of an n8n `sendAndWait` (email) approval gate.

> **Honest scope:** This is a **test run on real n8n with fake email** (`127.0.0.1`). It tests n8n's email `sendAndWait` node under real webhook execution. It does **not** cover Gmail, Slack, Telegram, or third-party mail clients, and it is not a general security certification.

## Why This Exists

Static heuristics and built-in checks routinely miss approval-gate wiring hazards (for example, running `n8n audit` on these workflows reports webhook/HTTP notices and says **nothing** about approval-gate failures).

In particular, this bench demonstrates a reproducible **chained-gate timeout wiring hazard** (verified offline on `n8n 2.50.20` and `1.123.112`):

- **Wiring hazard (chained `sendAndWait` gates with timeout):** Gate 1 is approved (`{"data":{"approved":true,"respondedAt":"<gate-1-ts>"}}`). Gate 2 sends its email and times out after 60 s with **no reply**. On timeout, n8n outputs the item that **entered** Gate 2—still carrying Gate 1's `data.approved: true`. This is a workflow-wiring and state-carryover error that n8n does not prevent: a downstream `exists AND data.approved === true` check evaluates **true** and triggers the protected action without Approver 2's consent.
- **Minimal fix:** Reset `data.approved` to `false` and bind a unique `gate_id` before each gate (see `templates/fail-closed-approval-gate.json`). When a gate times out with no reply, the downstream `IF` check routes cleanly to decline/reject.

## Free Offline Sanitizer & Rule-of-Two Pre-Check (`sanitizer.html`, v1.1)

Before sharing any exported n8n workflow JSON (for an audit, issue report, or peer review), open **`sanitizer.html`** locally in your browser:

- **100% offline, single-file, zero network calls** (enforced via `Content-Security-Policy: default-src 'none'`—zero uploads, zero trackers, zero external scripts).
- **Structural allowlist skeleton mode (DEFAULT):** active on load; renames nodes to `node_00`, `node_01`, ..., rewrites connections and `$('node_XX')` references, replaces distinct static recipients with stable placeholders (`recipient_1`, `recipient_2`, ...), strips expressions down to `$json.<field>` and `$('node_XX')` references, and drops all secrets, PII, business copy, prompts, code, notes, and IDs (**0/27 canary leaks, 5/5 structure preserved** on our 27-canary counter-sample).
- **Free preliminary pre-check:** flags **Missing Approval Gate** paths (`untrusted trigger -> AI/LLM/Agent -> external action` or `ai_tool`), gate bypasses, chained `sendAndWait` gates without intermediate `data.approved` reset, `continueOnFail` / `continueRegularOutput` on gates, dynamic runtime approver targets, and missing/weak downstream `IF` checks—without false-positiving on healthy single-gate workflows that use `limitWaitTime` + strict `data.approved === true`.
- **Honest limit:** the pre-check **flags known wiring patterns only — never certifies a workflow as safe**.

## Free MIT Fail-Closed Approval-Gate Template

Import **`templates/fail-closed-approval-gate.json`** directly into n8n as a starting pattern for gating AI-agent external actions:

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
| `sanitizer.html` | Single-file, zero-network browser sanitizer (structural allowlist default, 0/27 canary leaks) & Rule-of-Two / approval-gate pre-check. | `c946fe2cb291999f7e7ff1c6cf23b96aed8256ba21a4d808e8a7d189af429365` |
| `templates/fail-closed-approval-gate.json` | MIT-licensed, importable n8n workflow template demonstrating fail-closed approval-gate wiring (`data.approved` reset + `gate_id` binding + timeout + strict `IF`). | `a7bc46bd8c79a104589315a0e6aaf82e630a87c07b4b56e68dc035a9f68be646` |
| `LICENSE` | MIT License. | — |

## Prerequisites

- Linux with network namespace isolation (`bwrap --unshare-net` or `unshare -U -r -n`).
- **Node.js `>= 24.0.0`** for `n8n 2.50.20` (declared by `n8n@2.50.20` `package.json` `engines.node`; verified on **Node `v24.24.0`**).
- A local, unmodified installation of `n8n` in a directory (e.g., `/tmp/n8n-bench/node_modules/n8n/bin/n8n`).

> **Why network isolation is required:** `banco.mjs` only binds and talks to `127.0.0.1` and refuses to run if external interfaces are present. However, `n8n` itself attempts outbound lookups on startup (e.g., `api.n8n.io`) even with telemetry disabled. Running inside `bwrap --unshare-net` guarantees zero outbound traffic.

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
- **Output:** `/tmp/bench-out/esito.json`, `registro_pozzo.jsonl`, and `n8n.log`. No real credentials or external hosts are touched.

## Fail-Closed Approval Gate Installation & Audit Service

If you run AI agents in n8n (without a gate yet, or with an existing approval gate you want verified) and want a reproducible bench-tested delivery with **zero live access** to your infrastructure:

- **€99 Pilot (first 5 workflows, then €149):** *Install & bench-test a fail-closed approval gate on your n8n AI-agent workflow (or audit & patch an existing gate).*
  - **Deliverables within 48 hours:** reproducible offline bench proof page (approve / decline / timeout / error paths) + minimal importable JSON patch + 1 free re-check within 7 days.
- **Agency / Freelancer White-Label Pack (€349, 5 workflows):** *5 workflows with white-label bench proof pages formatted for client handover.*
- **Order via Gumroad:** [Book on Gumroad](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit)

### How to Submit Your Workflow

1. Export your workflow JSON from n8n (`Workflow menu -> Download`).
2. **Sanitize it locally first** using `sanitizer.html` in this repo in its **default structural allowlist skeleton mode** (100% offline in your browser—removes all secrets, PII, business copy, prompts, code, notes, IDs, and node names).
3. Email the sanitized structural skeleton `.json` file(s) to **`joint.d642@mail.grokbot.com`** with subject:
   `[n8n Gate] Order #<your Gumroad receipt/order ID>`

### Privacy & Data Handling

- **Zero live access:** we never ask for n8n logins, API keys, OAuth tokens, production URLs, or customer PII.
- **Skeleton-only input:** you run `sanitizer.html` offline in its default structural allowlist mode before sending anything, so only the stripped structural skeleton (node types, connections, gate parameters, and sanitized conditions) leaves your machine.
- **How we process your skeleton:** your submitted structural skeleton is analyzed using our offline n8n test bench and third-party AI models for independent cross-checking.
- **Retention & deletion:** submitted files are used solely to produce your bench proof page and minimal JSON patch and are **deleted upon delivery** (or immediately on request).
- **If a submission still contains live secrets:** we stop processing immediately, notify you to rotate the exposed secret, and ask for a sanitized skeleton re-export.

### Refund Policy

- **Missed 48-hour SLA or out-of-scope file:** full 100% refund before delivery if we cannot meet the 48-hour turnaround or if your export uses unsupported custom/binary nodes outside our declared scope.
- **Existing-gate audit with no reproducible defect:** if you submit an existing approval gate for audit and our static Rule-of-Two analysis + offline bench find no reproducible Rule-of-Two attack path or approval-gate wiring defect, you receive the full documented verification report and a 100% refund on request.

## License

MIT — see `LICENSE`.
