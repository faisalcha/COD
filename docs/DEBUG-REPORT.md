# Production Debugging Report — COD Autopilot

*Investigation notes from a debugging pass over the refactored services, read with a production hat on: what breaks when real couriers send real (messy, duplicated, out-of-order) traffic and two users click at once. Eight defects found, ranked by blast radius. Three are money-correctness bugs on the product's headline feature.*

---

## Severity summary

| ID | Severity | Location | One-line |
|---|---|---|---|
| **A** | 🔴 Critical | `reconcile()` | Partial remittance batch flags every other pending order as "cash leaked" |
| **B** | 🔴 Critical | `processStatusEvent()` | Out-of-order webhook regresses a DELIVERED order back to IN_TRANSIT |
| **C** | 🔴 Critical | `bookOrder()` | Concurrent book requests double-book the parcel (duplicate shipment + COD) |
| **D** | 🟠 High | `processStatusEvent()` | DELIVERED re-send resets reconciliation to PENDING, reverting reconciled cash |
| **E** | 🟠 High | `processStatusEvent()` | Idempotency key depends on courier timestamp; re-sends slip through |
| **F** | 🟡 Medium | webhook route | Queue-down drops the status event silently |
| **G** | 🟡 Medium | `reconcile()` | Bad CSV (`NaN` amount) poisons variance; empty `$transaction([])` |
| **H** | 🟢 Low | `pkr()` | `toLocaleString("en-PK")` inconsistent across Node ICU builds |

---

## Bug A — Partial remittance wrongly flags leakage 🔴

**Code functionality.** `reconcile()` matches a courier payout file to delivered COD orders, then identifies "leakage" — parcels that were delivered but never paid out.

**The problem.** The leakage step took every order still in `PENDING`, and flagged any whose `cn` was *not in the current file* as `DELIVERED_UNREMITTED`.

**Why it fails.** Couriers remit in **partial batches** — a Tuesday payout file contains a fraction of all outstanding parcels. Every other in-flight COD order is legitimately pending and simply not in *this* file. So on the very first reconciliation run, the system flags the entire rest of the book as leaked cash.

```ts
// BUGGY: "absent from this file" != "leaked"
const remittedCns = new Set(lines.map(l => l.cn));
const pending = await db.reconciliation.findMany({ where: { orgId, matchStatus: "PENDING" } });
for (const r of pending) if (!remittedCns.has(r.cn)) /* -> DELIVERED_UNREMITTED */;
```

**Edge cases that expose it.** Any real courier (they all batch); a store with more than one outstanding order; a second remittance file the same week.

**Fix.** Leakage is **age-based**, independent of the current file: a COD parcel is only "leaked" once it has been `PENDING` longer than the settlement grace window (`LEAKAGE_GRACE_DAYS`, default 14). The current batch no longer decides what's leaked elsewhere.

```ts
const cutoff = new Date(Date.now() - LEAKAGE_GRACE_DAYS * 864e5);
const stale = await db.reconciliation.findMany({
  where: { orgId, matchStatus: "PENDING", order: { statusAt: { lt: cutoff } } },
  select: { id: true },
});
```

---

## Bug B — Out-of-order webhook regresses a delivered order 🔴

**Code functionality.** `processStatusEvent()` maps a courier status to the internal lifecycle and updates the order.

**The problem.** It wrote whatever status arrived, unconditionally.

**Why it fails.** Webhooks are **not ordered**. Networks and courier retry queues routinely deliver `IN_TRANSIT` *after* `DELIVERED`. The naive write moves the order backwards from DELIVERED to IN_TRANSIT — the customer gets a "your order is on the way" message *after* receiving it, dashboards miscount, and the delivered→reconciliation branch is undermined.

**Edge cases.** Courier retries; multi-hub scans arriving out of sequence; a re-send during a courier outage recovery.

**Fix.** A **monotonic state machine**: rank each status, and never regress a terminal (`DELIVERED`, `RTO_RECEIVED`) or later state. Side-effects still fire, but the stored status only ever moves forward.

```ts
const isRegression = TERMINAL.includes(order.status) || RANK[internal] < RANK[order.status];
if (!isRegression) await db.order.update({ /* set status */ });
```

---

## Bug C — Concurrent booking double-books the parcel 🔴

**Code functionality.** `bookOrder()` reads the order, checks `cn` is empty, calls the courier, stores the returned `cn`.

**The problem.** Check-then-act (TOCTOU). The "is it already booked?" check and the booking write are separate, with an `await` (the courier API call) in between.

**Why it fails.** Two clicks, a double-submit, or a client retry fire two `bookOrder()` calls. Both read `cn = null`, both call the courier, the courier creates **two shipments**, and the store pays to ship — and collect COD on — a duplicate. This is real money and a real customer-facing mess.

**Edge cases.** Impatient double-click; mobile network retry; an at-least-once job runner calling book twice.

**Fix.** **Atomically claim** the order before calling the courier, using a conditional `updateMany` that only succeeds if `cn` is still null. Only the winner proceeds; the loser returns the current truth. On courier failure the claim is released for retry.

```ts
const claim = await db.order.updateMany({
  where: { id, orgId, cn: null, status: { in: ["NEW"] } },
  data: { status: "BOOKED", statusAt: new Date() },
});
if (claim.count === 0) { /* lost race -> return fresh, do not re-book */ }
```

*(Belt-and-braces: a partial unique index on `(orgId, externalId)` per shipment at the courier, plus storing the courier's idempotency key where supported, closes the residual window where the process dies mid-call.)*

---

## Bug D — Delivered re-send reverts reconciled cash 🟠

**Why it fails.** The DELIVERED branch did `upsert({ update: { matchStatus: "PENDING" } })`. A duplicate DELIVERED push (common) therefore reset an order that may already be `MATCHED`/`SHORT`/`OVER` back to `PENDING` — silently un-reconciling settled cash and feeding Bug A's false leakage.

**Fix.** `update: {}` — create the reconciliation row if absent, never mutate an existing one from the status path.

---

## Bug E — Idempotency key trusts the courier's clock 🟠

**Why it fails.** `idemKey = courier:cn:rawStatus:eventTs`, where `eventTs` came from the payload. A courier that omits the field (→ `new Date()` each time) or re-sends with a refreshed timestamp produces a *different* key for the *same logical event*, so the dedupe `create` doesn't collide and the event processes twice.

**Fix.** Key on the **meaningful tuple** `courier:cn:internalStatus`. The same logical transition dedupes regardless of cosmetic timestamp differences. (Re-entering a status legitimately, e.g. a second failed attempt, is handled by the side-effect inserts being independently idempotent.)

---

## Bug F — Queue-down silently drops the event 🟡

**Why it fails.** In async mode, `await statusQueue.add(...)` inside the request; if Redis is down it throws, the route returns 500, and depending on the courier's retry policy the status update can be lost entirely.

**Fix.** On enqueue failure, **fall back to inline processing** so the event is never dropped, then ack. Also added `attempts` + exponential backoff to the job so transient worker failures retry instead of vanishing.

---

## Bug G — Malformed remittance input 🟡

**Why it fails.** `Number("abc")` → `NaN`; `expected.minus(NaN)` produces a `NaN` variance that classifies unpredictably. A file with zero valid lines also reached `db.$transaction([])`.

**Fix.** Validate and **dedupe** lines up front (drop non-finite/negative amounts into a `skipped` counter, last-write-wins per `cn`), tolerate bad dates, and **chunk** writes (`TX_CHUNK = 200`) so a 5,000-line file can't exceed the transaction parameter ceiling or hold long locks.

---

## Bug H — Locale formatting drift 🟢

**Why it fails.** `toLocaleString("en-PK")` depends on the Node ICU build; on `small-icu` images it silently falls back, so staging and prod can render different grouping.

**Fix.** A single reused `Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })` (grouping identical for PKR display), with non-finite inputs guarded to `0`.

---

## Cross-cutting hardening applied

- **Idempotency everywhere a courier can retry** — the entire status path is now safe to run more than once, which is also what makes Bug F's inline fallback and the worker's retries safe.
- **Money never touches `NaN`** and arithmetic stays in `Decimal`.
- **No unbounded request bodies** on the public webhook (64 KB cap) and **both JSON and form-encoded** payloads accepted (Leopards LCS-Push has historically posted form data).

## Recommended tests to lock these down

1. `reconcile()` with a partial batch → asserts other pending orders stay `PENDING` (Bug A).
2. Feed `IN_TRANSIT` after `DELIVERED` → status stays `DELIVERED` (Bug B).
3. Fire two `bookOrder()` concurrently → exactly one courier call, one `cn` (Bug C).
4. Duplicate `DELIVERED` after reconciliation → `matchStatus` unchanged (Bug D).
5. Re-send with a different timestamp → processed once (Bug E).

These are now straightforward to write because the logic is pure and the side-effects are isolated — the earlier refactor paid for itself here.

---

*Production-ready fixed modules accompany this report: `services/reconciliation.ts`, `services/status.ts`, `services/orders.ts`, `lib/money.ts`, and the webhook route. Behaviour for valid, in-order, single-fire traffic is unchanged — the fixes only alter what happens under the messy conditions production actually produces.*
