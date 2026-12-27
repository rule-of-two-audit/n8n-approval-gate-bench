# n8n Approval-Gate Test Bench (Offline, Real n8n + Mock SMTP)

A zero-dependency Node.js test bench (`banco.mjs`) that runs **real, unmodified n8n** completely offline on `127.0.0.1` with a local mock SMTP server and a local HTTP sink to verify what actually passes downstream of an n8n `sendAndWait` (email) approval gate.

> **Honest scope:** This is a **test run on real n8n with fake email** (`127.0.0.1`). It tests n8n's email `sendAndWait` node under real webhook execution. It does **not** cover Gmail, Slack, Telegram, or third-party mail clients, and it is not a general security certification.

## Why This Exists

Static heuristics and built-in checks routinely miss approval-gate wiring bugs (for example, running `n8n audit` on these workflows reports webhook/HTTP notices and says **nothing** about approval-gate failures).

In particular, this bench demonstrates a reproducible **chained-gate timeout bug** (verified on `n8n 2.50.20` and `1.123.112` offline):

- **Bug (chained `sendAndWait` gates with timeout):** Gate 1 is approved (`{"data":{"approved":true,"respondedAt":"<gate-1-ts>"}}`). Gate 2 sends its email and times out after 60 s with **no reply**. On timeout, n8n outputs the item that **entered** Gate 2—still carrying Gate 1's `data.approved: true`. A downstream `exists AND data.approved === true` check evaluates **true** and triggers the protected action without Approver 2's consent.
- **Minimal fix:** Remove or reset `data.approved` before Gate 2 (or bind each approval to a unique request/gate ID). When Gate 2 times out after 60 s with no reply, the downstream check routes cleanly to decline/reject.

## What Is Included

| File | Description |
| --- | --- |
| `banco.mjs` | Single-file Node.js test bench (mock SMTP on `127.0.0.1:2525`, HTTP sink on `127.0.0.1:8099`, n8n runner on `127.0.0.1:5678`, cell-by-cell comparison). Refuses to start if a non-loopback network interface is visible. |
| `flussi.json` | The 8 synthetic workflows (6 single-gate + 2 chained-gate: buggy vs. fixed) generated and imported by `banco.mjs`. |
| `previsioni.json` | Part 1 expected matrix: **40 cells** (8 scenarios x 5 downstream checks: Approve, Decline, Timeout, Robot/Bot GET click, SMTP send failure with `continueOnFail`, single-button gate, etc.). |
| `previsioni_fila.json` | Part 2 expected matrix: **4 cells** (chained approval gates: buggy vs. fixed, on approve vs. timeout). |
| `LICENSE` | MIT License. |

## Prerequisites

- Linux with network namespace isolation (`bwrap --unshare-net` or `unshare -U -r -n`).
- Node.js compatible with your target n8n version (e.g., Node 22/24 for `n8n 2.50.20`).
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
- **Expected result on `n8n 2.50.20` and `1.123.112`:** `40/40` on Part 1 and `4/4` on Part 2.
- **Output:** `/tmp/bench-out/esito.json`, `registro_pozzo.jsonl`, and `n8n.log`. No real credentials or external hosts are touched.

## Need a Manual Security Audit of Your Production n8n Workflow?

If you run AI agents or approval gates in n8n (Email, Slack, Telegram, Gmail, HTTP, DB/CRM) and want a human-reviewed **Rule-of-Two + Approval-Gate Audit** on your exported JSON (credentials stripped, read-only, zero access to your stack):

- **Pilot Offer:** **€99** fixed price (1 anonymized workflow JSON, 5 pilot slots).
- **Deliverable:** Before/After reproducible report + minimal JSON patch within **48 hours**.
- **Order via Gumroad:** Pilot checkout link coming shortly (open a GitHub issue for early access).

## License

MIT — see `LICENSE`.
