# COD Autopilot — Production-Scale System Architecture

*Senior architect's design for scaling from one seller to thousands, and from hundreds of parcels to millions of status events a day. The MVP proved the product; this document is about what carries it to scale — where the load concentrates, where it breaks first, and the minimal production build that's correct under that load.*

---

## 1. Scaling thesis — where the load actually is

This is not a CRUD app with even traffic. The load is shaped by one fact: **inbound courier status webhooks dwarf everything else.** A single delivered parcel generates 4–6 status pushes; a store doing 2,000 orders/month is ~10k pushes/month; a thousand such stores is ~10M events/month, arriving in spiky bursts (couriers batch-push on hub scans). Meanwhile, *outbound* writes (orders created, bookings) are orders of magnitude fewer, and *reads* (dashboard) are bursty but cacheable.

So the architecture optimises, in priority order:
1. **Ingest webhooks without loss and without blocking the courier** — the hot path.
2. **Process them asynchronously and idempotently** — absorb bursts, survive retries.
3. **Serve reads from cache** — keep the DB free for writes.
4. **Reliable outbound effects** — never lose a customer message or double-book.

Everything below follows from those four.

---

## 2. Architecture (high level)

```
                    ┌──────────── Edge / LB (TLS, geo) ────────────┐
                    │                                              │
  Sellers ────────▶ │  Next.js app servers (stateless, N replicas) │
                    │   • UI (RSC reads via cache)                 │
  Couriers ──push─▶ │   • API routes                               │
                    │   • webhook ingest: persist-then-ack         │
                    └───────┬───────────────┬──────────────┬───────┘
                            │ (cache R/W)    │ (durable     │ (enqueue)
                            ▼                │  INSERT)     ▼
                     ┌────────────┐          ▼        ┌───────────┐
                     │   Redis    │   ┌─────────────┐ │  BullMQ   │
                     │ cache +    │   │ PostgreSQL  │ │ (Redis)   │
                     │ rate-limit │   │ primary     │ └─────┬─────┘
                     │ + queues   │   │  + replicas │       │
                     └────────────┘   └──────┬──────┘       │
                            ▲                 │ (read        │
                            │ invalidate      │  replicas)   ▼
                            │            ┌────┴─────────────────────┐
                            └────────────┤ Worker fleet (stateless) │
                                         │  • status processor       │
                                         │  • outbox dispatcher       │
                                         │  • reaper (orphan re-queue)│
                                         └────────────────────────────┘
```

**Why this shape:**
- **Stateless app + worker tiers** → scale horizontally by adding replicas; no sticky state.
- **Redis is the shock absorber** — cache, rate-limit, and queue all live here, keeping bursts off Postgres.
- **Postgres primary for writes, read replicas for reporting** — the read/write split matches the workload.
- **The worker fleet scales independently of the web tier** — a webhook storm scales workers, not app servers.

---

## 3. Component structure

| Component | Responsibility | Scales by |
|---|---|---|
| **Edge/LB** | TLS, routing, basic DDoS | managed |
| **App server** (Next.js) | UI, API, webhook *ingest only* | replicas |
| **Redis** | cache, rate limiter, BullMQ broker | vertical, then cluster |
| **Postgres primary** | source of truth, all writes | vertical + partitioning |
| **Postgres replicas** | dashboard/report reads | add replicas |
| **Status worker** | normalize + apply state changes | concurrency + replicas |
| **Outbox dispatcher** | send WhatsApp / book couriers | concurrency |
| **Reaper** | re-enqueue orphaned inbox/outbox rows | singleton (cron) |

Code is organised so each maps to a module: `services/ingest.ts`, `services/process-status.ts`, `services/outbox.ts`, `services/dashboard.ts`, `lib/cache.ts`, `lib/ratelimit.ts`, `lib/queue.ts`, `worker/index.ts`.

---

## 4. Data flow — the critical path (webhook → state → effect)

```
Courier POST /webhooks/courier/{webhookId}/{COURIER}
   │
   ├─ rate limit (Redis sliding window, fail-open)        ~0.2ms
   ├─ resolve webhookId→orgId (cached 5 min)              ~0.1ms (hit)
   ├─ bound + parse body (64KB cap, json|form)
   ├─ ingestWebhook():
   │     INSERT webhook_inbox (unique hash)  ◀── durability point
   │     enqueue {inboxId} to BullMQ
   └─ 200 OK  ◀── courier ack'd after ONE indexed insert (~2–5ms)

         … asynchronously, in the worker fleet …

Status worker picks up {inboxId}
   ├─ load inbox row
   ├─ parse + normalize status (registry)
   ├─ monotonic guard (never regress DELIVERED/terminal)
   └─ ONE transaction:
         update order status
         enqueue outbox effect (WhatsApp)      ◀── transactional outbox
         upsert reconciliation (create-if-absent)
         mark inbox row DONE
   └─ invalidate org dashboard cache tag

Outbox dispatcher picks up effect
   └─ send WhatsApp (at-least-once, dedupKey) → mark DONE
```

**The two patterns that make this safe at scale:**

- **Inbox (persist-then-process):** the courier is ack'd the instant the raw event is durably stored, not after processing. Bursts can't time out the courier (which triggers retry storms), and nothing is lost if the worker is down — the row waits. Dedup is a unique hash, so courier re-sends are free.
- **Transactional outbox:** the state change and the "send a WhatsApp" intent commit in the *same* transaction. This eliminates the dual-write failure modes — "DB updated but message lost" and "message sent but DB rolled back." The dispatcher then delivers at-least-once, deduped by key.

The **reaper** closes the last gap: if enqueue fails after the inbox INSERT (Redis blip), the row sits `PENDING` and the reaper re-enqueues it within a minute. No event is ever silently dropped.

---

## 5. API design

REST, versioned under `/api`. Two distinct trust zones:

**Public (courier-facing), no session:**
| Method | Path | Notes |
|---|---|---|
| POST | `/api/webhooks/courier/{webhookId}/{courier}` | rate-limited, body-capped, durable ingest, instant ack |

**Authenticated (seller-facing), JWT + tenant scope:**
| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/{register,login,logout}` | rate-limited |
| GET/POST | `/api/orders` | list (cached) / create |
| GET | `/api/orders/{id}` | detail |
| POST | `/api/orders/{id}/book` | atomic claim → courier book |
| GET/POST | `/api/reconciliation` | exceptions / ingest remittance |
| GET | `/api/dashboard` | cached KPIs |

**Conventions:** idempotency via natural keys (inbox hash, outbox dedupKey, order `(orgId,externalId)`); consistent error envelope `{ error }`; 401 vs 400 vs 429 distinguished; cursor pagination (not OFFSET) on list endpoints for large tenants.

---

## 6. Database schema (scale-relevant parts)

Base tables (`Org`, `User`, `Order`, `RtoLog`, `Reconciliation`, `CourierConfig`) carry forward. Scale adds two **durability tables** (`prisma/schema-additions.prisma`):

- **`WebhookInbox`** — `id`, `orgId`, `courier`, `hash @unique` (dedup), `payload Json`, `status`, indexed `(status, createdAt)` for the reaper scan. The landing zone for every inbound event.
- **`Outbox`** — `id`, `type`, `dedupKey @unique`, `payload`, `status`, `attempts`, indexed `(status, createdAt)`. The reliable-send buffer.

**Indexing strategy (the queries that matter):**
- `Order (orgId, status)` and `(orgId, cn)` — status lookups and webhook→order resolution.
- `Order (orgId, externalId) @unique` — create idempotency.
- `WebhookEvent.idemKey @unique` / `WebhookInbox.hash @unique` — dedup at the DB layer, not in app code.
- `Reconciliation (orgId, matchStatus)` — exceptions + dashboard groupBy.

**Partitioning (when it's needed, not before):** `WebhookInbox` and `WebhookEvent` are append-heavy and time-ordered — partition by month (`createdAt`) once they reach tens of millions of rows, and drop old partitions instead of `DELETE`. `Order`/`Reconciliation` partition by `orgId` hash only at extreme multi-tenant scale. Until then, the indexes above carry it — premature partitioning is its own bug source.

---

## 7. Caching strategy

Redis read-through (`lib/cache.ts`), with three deliberate properties:

1. **TTL + tag invalidation.** Dashboard KPIs cache for 30s tagged `org:{id}`; the status processor calls `invalidateTag('org:{id}')` on any state change, so the cache is *both* time- and event-bounded — sellers see fresh numbers right after a delivery, not 30s later.
2. **Stampede protection (single-flight).** On a cache miss for a hot key, one request acquires a short Redis lock and loads; concurrent requests briefly wait for the fill instead of all hammering Postgres. This is what stops a cache expiry from becoming a thundering-herd DB spike.
3. **Hot-config caching.** `webhookId → orgId` is cached 5 min on the webhook hot path — it almost never changes, and it removes a DB round-trip from every single inbound event.

**What is *not* cached:** anything on the write path or money-mutating reads (reconciliation exceptions are read fresh). Cache correctness bugs on cash figures aren't worth the latency saved.

**Eviction:** `allkeys-lru` with generous TTLs; cache loss is never a correctness problem here, only a temporary latency one — by design, Postgres remains the single source of truth.

---

## 8. Rate limiting

Sliding-window, Redis sorted-set, atomic via Lua (`lib/ratelimit.ts`) so concurrent requests can't over-admit. Applied per-`webhookId` on the public webhook (600/10s — generous for legitimate hub bursts, fatal to a runaway loop) and per-IP on auth. **Fail-open:** if the limiter's Redis call errors, it admits the request rather than letting the limiter become the outage. Protecting availability beats perfect enforcement.

---

## 9. Failure modes & how the design survives them

| Failure | Behaviour |
|---|---|
| Worker fleet down | Webhooks still ack (inbox INSERT); events queue; processing resumes on recovery. No loss. |
| Redis/queue blip after inbox INSERT | Row left `PENDING`; reaper re-enqueues within 60s. |
| Courier re-sends an event | Inbox `hash` unique → instant idempotent ack; processor idempotent anyway. |
| Out-of-order push | Monotonic guard refuses to regress a terminal state. |
| Postgres primary failover | App/worker reconnect; in-flight jobs retry with backoff (idempotent → safe). |
| Cache down | Read-through falls back to DB; correctness unaffected, latency up. |
| WhatsApp BSP down | Outbox rows stay `PENDING`, retried with backoff; messages delayed, never lost. |

---

## 10. Minimal production build (what's in this repo)

The code here is the *minimal* set that is correct at scale — not a re-paste of the whole app, but the load-bearing pieces the MVP lacked:

- `lib/cache.ts` — read-through cache, stampede lock, tag invalidation.
- `lib/ratelimit.ts` — atomic sliding-window limiter, fail-open.
- `services/ingest.ts` — durable persist-then-process webhook inbox.
- `services/process-status.ts` — idempotent, monotonic status processor with transactional outbox + cache busting.
- `services/outbox.ts` — transactional effect enqueue.
- `services/dashboard.ts` — cached, DB-aggregated KPIs.
- `worker/index.ts` — status processor + outbox dispatcher + reaper.
- `app/api/webhooks/.../route.ts` — the rate-limited, bounded, instant-ack ingest endpoint.
- `prisma/schema-additions.prisma` — `WebhookInbox` + `Outbox`.

**Deploy shape (minimal but production):** 2 app replicas + 2 worker replicas behind a load balancer, one Postgres primary + one read replica, one Redis (with persistence) for cache/queue/limiter. That handles low-millions of events/month; scale each tier independently as load dictates.

## 11. Deferred (with reasons)

- **Postgres partitioning** — wait for the row counts; the indexes carry it first.
- **Redis Cluster** — single Redis with persistence is fine until cache+queue throughput justifies sharding.
- **Webhook signature verification** — courier-dependent; the durable inbox makes adding it a pure validation step.
- **Outbox → courier booking** effect type is scaffolded but the booking flow itself stays synchronous in the MVP (low volume, user is waiting on the result).
- **Observability** (traces/metrics on queue depth, inbox lag, cache hit rate) — the first thing to add operationally; the queue-depth and inbox-`PENDING`-age are the two alerts that matter most.

---

*The throughline: the database is the source of truth and is protected at all costs — Redis absorbs bursts and reads, the inbox guarantees durability before acking, the outbox guarantees effects, and every consumer is idempotent so the whole pipeline is safe to retry. That combination is what lets the same design serve one seller or ten thousand.*
