# Performance Optimization Report — COD Autopilot

*Performance engineer's pass over the system, prioritised by call frequency × cost. The rule throughout: a microsecond on the webhook path (millions of calls/month) outweighs a millisecond on a seller page (thousands). I optimised where the volume is, measured the wins in round-trips and allocations rather than vibes, and avoided "optimisations" that trade correctness for speed.*

---

## Where the time goes (the profile that matters)

| Path | Frequency | Cost driver |
|---|---|---|
| **Webhook ingest** | ~millions/mo | DB INSERT + hash + enqueue, on the courier's clock |
| **Status processing** | ~millions/mo | sequential DB round-trips per event |
| **Dashboard read** | thousands/mo, bursty | multiple aggregate queries |
| **Orders list render** | thousands/mo | query depth + per-cell formatting + React reconciliation |

Two of these run millions of times. That's where 90% of the wins are, so that's where I spent the effort.

---

## Performance issues found

### 🔴 P1 — Status processor: sequential round-trips per event
`processInboxRow()` issued `findUnique(inbox)` → `findFirst(order)` → `$transaction(...)` → `invalidateTag()` as **four sequential network hops**, and each early-exit branch (malformed/unmapped/orphan) fired its own separate `UPDATE`. At millions of events, every avoidable hop is real worker time and DB connection occupancy.

### 🔴 P2 — Cache invalidation on *every* status event → reload stampede
The processor called `invalidateTag('org:{id}')` on **every** status change. But most events (`PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`) don't move any number the dashboard displays. So the cache was being busted constantly, and each bust means the next dashboard load misses cache and re-runs the aggregate queries — a self-inflicted herd driven by routine in-transit scans.

### 🟠 P3 — `invalidateTag` did N+1 deletes with a blocking `DEL`
It ran `SMEMBERS` (loads the whole set into app memory), then pipelined one `DEL` per member. Two RTTs plus per-member commands, and `DEL` on large values blocks the Redis event loop.

### 🟠 P4 — Missing covering indexes on the per-event lookups
The two queries that run on *every* event — dedup INSERT (`hash`, already unique ✓) and order resolution (`WHERE orgId = ? AND cn = ?`) — had no covering index on the order lookup. As `Order` grows past a few hundred thousand rows, that lookup drifts toward a scan and drags the whole pipeline with it.

### 🟠 P5 — Ingest: redundant serialization + enqueue on the ack-critical path
`JSON.stringify(rawBody)` for the hash, then Prisma serializes `rawBody` **again** for the `Json` column; and `await statusQueue.add(...)` put a Redis RTT on the path the courier waits for, inflating p99 ack latency for no durability benefit (the reaper already covers enqueue failure).

### 🟡 P6 — Dashboard: 5 aggregate queries per cache miss
Three separate `COUNT`s on `Order` (total, delivered, in-transit) plus an rto count plus a recon `groupBy` — five round-trips when the three order counts are one grouped scan of the same index.

### 🟡 P7 — Orders list: OFFSET-style depth + per-cell formatter + full re-render
`findMany({ take: 100 })` is fine now but the pattern doesn't paginate; deep history would need OFFSET (O(N) scan-and-discard). Each cell called `Number(x).toLocaleString("en-PK")`, which **constructs a fresh `Intl.NumberFormat` per call** (one of the more expensive things you can do in a render loop). And the whole table re-rendered on any change because rows weren't memoized.

---

## Optimization strategies & improved code

### P1 → tiny selects + batched exits
The processor now `select`s only the columns it uses (smaller rows over the wire, index-only where possible), and all terminal early-exits route through one `finish()` helper instead of duplicated UPDATEs. The transaction still bundles the real work into a single commit.

### P2 → invalidate only on dashboard-affecting transitions
```ts
const DASHBOARD_AFFECTING = new Set(["DELIVERED","RTO_INITIATED","RTO_RECEIVED","BOOKED"]);
// ...
if (!isRegression && DASHBOARD_AFFECTING.has(internal)) {
  await invalidateTag(`org:${row.orgId}`);
}
```
The majority of events (the in-transit scans) no longer touch the cache at all. This is the single highest-leverage change: it removes both an RTT per event *and* the downstream reload herd.

### P3 → single-RTT, non-blocking invalidation
```lua
local members = redis.call('SMEMBERS', KEYS[1])
if #members > 0 then redis.call('UNLINK', unpack(members)) end
redis.call('UNLINK', KEYS[1])
```
Gather + delete server-side in one `eval`; `UNLINK` reclaims memory on a background thread instead of blocking. (Fixed a correctness detail while here: the tag set now stores the fully-prefixed key so the UNLINK targets the real entries.)

### P4 → covering + partial indexes
```sql
CREATE INDEX CONCURRENTLY ix_order_org_cn_cover ON "Order" ("orgId","cn")
  INCLUDE ("id","status","paymentType","phone","customerName","codAmount");
CREATE INDEX CONCURRENTLY ix_inbox_pending ON "WebhookInbox" ("createdAt")
  WHERE status = 'PENDING';
```
The order lookup becomes index-only (no heap fetch). The reaper's partial index contains *only* PENDING rows, so its scan stays tiny no matter how many DONE rows accumulate. `CONCURRENTLY` so it ships without locking writes.

### P5 → one serialization, non-blocking enqueue
```ts
const raw = typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody);
const hash = createHash("sha256").update(orgId).update(courier).update(raw).digest("hex");
// ...
statusQueue.add("status", { inboxId }, {...}).catch(e => console.error(...)); // not awaited
```
The ack now returns after a single indexed INSERT; the enqueue races in the background with the reaper as its safety net. Streaming the hash inputs avoids building one big concatenated string.

### P6 → collapse three counts into one grouped scan
```ts
const orderGroups = await db.order.groupBy({ by: ["status"], where: { orgId }, _count: { _all: true } });
// tally total / delivered / inTransit from the single result set
```
Five round-trips → three, and the three order counts become one index scan.

### P7 → keyset pagination + shared formatter + memoized rows
- **Keyset (cursor) pagination** (`orders-list.ts`): `WHERE (createdAt,id) < cursor` over the index — O(pageSize) regardless of how deep into history you scroll, versus OFFSET's O(N).
- **One `Intl.NumberFormat` per module**, reused across all cells, instead of one per cell per render.
- **`memo`-wrapped `OrderRow`**: a status push re-renders the page, but unchanged rows skip React reconciliation — turning an O(rows) re-render into O(changed rows).

---

## Impact summary

| Issue | Before | After |
|---|---|---|
| P1 status processor | 4 sequential hops + dup UPDATEs | minimal selects, batched exits |
| P2 cache bust frequency | every event | only dashboard-affecting events (~⅓) |
| P3 tag invalidation | 2 RTT + N blocking DELs | 1 RTT, non-blocking UNLINK |
| P4 order lookup | scan risk at scale | index-only |
| P5 ack latency | INSERT + Redis RTT | INSERT only |
| P6 dashboard miss | 5 queries | 3 queries |
| P7 list render | per-cell formatter, full re-render, OFFSET | shared formatter, memoized rows, keyset |

The compounding win is P2 + P1 + P4 together: they attack the same millions-of-times path from three angles — fewer cache busts, fewer hops per event, and an index-only lookup — so the per-event cost drops on CPU, network, and DB simultaneously, which is what actually moves sustained throughput.

---

## Memory notes

- **Streaming hash inputs** (P5) avoids a large transient concatenated string per event.
- **`UNLINK` over `DEL`** (P3) moves reclamation off the Redis main thread.
- **Tiny `select`s** (P1) keep per-event row buffers small — meaningful at high worker concurrency where many rows are in flight at once.
- **Keyset pagination** (P7) bounds the result set the app holds, versus large OFFSET fetches.

## Deliberately NOT optimized (and why)

- **No caching of money/reconciliation reads** — correctness on cash figures beats the latency saved; these stay fresh from PG.
- **No micro-tuning of the registry/normalize maps** — already O(1) object lookups; "optimising" them would be noise.
- **Didn't drop the transaction in the processor** — the atomicity is a correctness guarantee from the debugging pass, not overhead to shave.
- **No premature partitioning** — the indexes above carry it; partitioning is a row-count-triggered decision, not a today decision.

---

## How to verify (since these need a live stack)

1. `EXPLAIN (ANALYZE, BUFFERS)` the order-resolution query before/after `ix_order_org_cn_cover` — expect Index Only Scan, zero heap fetches.
2. Load-test the webhook endpoint (e.g. k6) at a sustained burst; compare p99 ack latency before/after the non-blocking enqueue.
3. Watch Redis `INFO commandstats` for the `eval`/`unlink` vs prior `del` volume, and the cache hit-rate climb once P2 stops over-invalidating.
4. React Profiler on the orders table: confirm unchanged rows show no re-render after a single order's status changes.

*Profiling beats intuition — treat the numbers from these four checks as the real acceptance test, not the reasoning above.*
