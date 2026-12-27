# n8n Approval-Gate Test Bench (Offline, Real n8n + Mock SMTP)

A zero-dependency Node.js test bench (`banco.mjs`) that runs **real, unmodified n8n** completely offline on `127.0.0.1` with a local mock SMTP server and a local HTTP sink to verify what actually passes downstream of an n8n `sendAndWait` (email) approval gate.

> **Honest scope:** This is a **test run on real n8n with fake email** (`127.0.0.1`). It tests n8n's email `sendAndWait` node under real webhook execution. It does **not** cover Gmail, Slack, Telegram, or third-party mail clients, and it is not a general security certification.

## Why This Exists

Static heuristics and built-in checks routinely miss approval-gate wiring hazards (for example, running `n8n audit` on these workflows reports webhook/HTTP notices and says **nothing** about approval-gate failures).

In particular, this bench demonstrates a reproducible **chained-gate timeout wiring hazard** (verified offline on `n8n 2.50.20` and `1.123.112`):

- **Wiring hazard (chained `sendAndWait` gates with timeout):** Gate 1 is approved (`{"data":{"approved":true,"respondedAt":"<gate-1-ts>"}}`). Gate 2 sends its email and times out after 60 s with **no reply**. On timeout, n8n outputs the item that **entered** Gate 2—still carrying Gate 1's `data.approved: true`. This is a workflow-wiring and state-carryover error that n8n does not prevent: a downstream `exists AND data.approved === true` check evaluates **true** and triggers the protected action without Approver 2's consent.
- **Minimal fix:** Remove or reset `data.approved` before Gate 2 (or bind each approval to a unique request/gate ID). When Gate 2 times out after 60 s with no reply, the downstream check routes cleanly to decline/reject.

## Free Offline Sanitizer & Rule-of-Two Pre-Check (`sanitizer.html`)

Before sharing any exported n8n workflow JSON (for an audit, issue report, or peer review), open **`sanitizer.html`** locally in your browser:

- **100% offline, single-file, zero network calls** (enforced via `Content-Security-Policy: default-src 'none'`—zero uploads, zero trackers, zero external scripts).
- **Redacts sensitive data locally:** strips `pinData`, credential IDs/names, hardcoded API keys/Bearer/JWT/webhook tokens, private URLs/IPs, email addresses, and chat IDs, showing a redaction count before you download the sanitized JSON.
- **Free preliminary pre-check:** flags the specific Rule-of-Two and approval-gate patterns proven by this bench (chained `sendAndWait` gates without intermediate `data.approved` reset, `limitWaitTime` timeouts, `continueOnFail` / `continueRegularOutput` on gates, untrusted triggers wired to external action sinks).
- **Honest limit:** the pre-check flags known patterns only and **never certifies a workflow as safe**.

## What Is Included

| File | Description |
| --- | --- |
| `banco.mjs` | Single-file Node.js test bench (mock SMTP on `127.0.0.1:2525`, HTTP sink on `127.0.0.1:8099`, n8n runner on `127.0.0.1:5678`, cell-by-cell comparison). Refuses to start if a non-loopback network interface is visible. |
| `flussi.json` | The **8 synthetic workflows** (**7 single-gate flows `S1–S7` + 1 chained two-gate flow `S8`**, tested in buggy vs. fixed variants) generated and imported by `banco.mjs`. |
| `previsioni.json` | Part 1 expected matrix: **40 cells** (8 scenarios x 5 downstream checks: Approve, Decline, Timeout, Robot/Bot GET click, SMTP send failure with `continueOnFail`, single-button gate, etc.). |
| `previsioni_fila.json` | Part 2 expected matrix: **4 cells** (chained approval gates: buggy vs. fixed, on approve vs. timeout). |
| `sanitizer.html` | Single-file, zero-network browser tool to strip secrets/PII/`pinData` from exported n8n JSON and run a free preliminary Rule-of-Two & approval-gate pre-check. |
| `LICENSE` | MIT License. |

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

## Rule-of-Two & Approval-Gate Security Audit (Pilot — €99)

If you run AI agents or approval gates in n8n (Email, Slack, Telegram, Gmail, HTTP, DB/CRM) and want a structured **AI-assisted, independently cross-checked, reproducible audit** on your exported workflow JSON (zero live access to your stack):

- **What the audit actually includes:**
  1. **Static Rule-of-Two analysis:** maps every path where untrusted input, sensitive data/credentials, and external actions or state changes meet without a fail-closed approval gate.
  2. **Dynamic offline timeout-chain harness:** replays applicable approval-gate topologies against real, unmodified n8n in an offline sandbox to verify timeout, decline, retry, and `continueOnFail` behavior.
  3. **Structured remediation report + minimal JSON patch:** node-level fixes and before/after verification delivered within **48 hours**, plus one free re-check on your patched JSON within 7 days.
- **Pilot Offer:** **€99** fixed price (1 sanitized workflow export—or up to 3 tightly coupled sub-workflows—5 pilot slots).
- **Order via Gumroad:** [Book a €99 Pilot Slot on Gumroad](https://ruleoftwoaudit.gumroad.com/l/n8n-approval-gate-audit)

### How to Submit Your Workflow

1. Export your workflow JSON from n8n (`Workflow menu -> Download`).
2. **Sanitize it locally first** using `sanitizer.html` in this repo (runs 100% offline in your browser) to strip `pinData`, credential IDs, hardcoded tokens, private URLs, and emails.
3. Email the sanitized `.json` file(s) to **`joint.d642@mail.grokbot.com`** with subject:
   `[n8n Audit] Order #<your Gumroad receipt/order ID>`

### Confidentiality & Sanitization Policy

- **Zero live access:** we never ask for n8n logins, API keys, OAuth tokens, production URLs, or customer PII.
- **Private handling:** submitted workflow exports are used exclusively to produce your audit report and patch, are never published or shared with third parties, and are deleted upon request (or automatically 14 days after delivery and re-check window close).
- **If a submission still contains live secrets:** we stop processing, notify you to rotate the exposed secret, and ask for a sanitized re-export.

### Refund Policy

- **Nothing reproducible found:** if our static Rule-of-Two analysis and dynamic approval-gate harness find **no reproducible Rule-of-Two attack path or approval-gate wiring defect** in your submitted workflow, you receive the full documented verification report **and a 100% refund on request**.
- **Missed 48-hour SLA or out-of-scope file:** full 100% refund before delivery if we cannot meet the 48-hour turnaround or if your export uses unsupported custom/binary nodes outside our declared scope.

## License

MIT — see `LICENSE`.
