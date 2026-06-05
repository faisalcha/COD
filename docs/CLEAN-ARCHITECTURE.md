# Clean Architecture Refactor — COD Autopilot

*Restructuring the status-processing core into clean (hexagonal / ports-and-adapters) architecture. Behaviour is identical — same webhook contract, same state machine, same effects. What changes is that business rules no longer depend on Prisma, Redis, or BullMQ, so the domain is testable in isolation and infrastructure is swappable.*

---

## 1. The problem with the previous structure

The services worked, but they conflated three different kinds of logic in one file:

```ts
// BEFORE — process-status.ts mixed all three:
const row = await db.webhookInbox.findUnique(...)      // infrastructure (Prisma)
const isRegression = RANK[internal] < RANK[order.status] // domain rule
await db.$transaction(async (tx) => { ... })             // application orchestration
await invalidateTag(`org:${row.orgId}`)                  // infrastructure (Redis)
```

Consequences: the state-machine rule (a real business invariant) couldn't be tested without a live database; swapping Postgres or the queue meant editing business logic; and the "what should happen" decision was tangled with "how to persist it." That's the coupling this refactor removes.

---

## 2. The dependency rule

One rule governs everything: **source dependencies point inward only.**

```
        ┌──────────────────────────────────────────────┐
        │                 INTERFACE                     │  HTTP routes, worker
        │   (transport adapters; no business logic)     │
        │   ┌──────────────────────────────────────┐   │
        │   │            INFRASTRUCTURE             │   │  Prisma, Redis, BullMQ,
        │   │   (implements the application ports)  │   │  courier HTTP
        │   │   ┌──────────────────────────────┐   │   │
        │   │   │         APPLICATION          │   │   │  use cases + PORTS
        │   │   │   (orchestration via ports)  │   │   │  (interfaces only)
        │   │   │   ┌──────────────────────┐   │   │   │
        │   │   │   │       DOMAIN         │   │   │   │  entities, value objects,
        │   │   │   │  (pure rules, no I/O)│   │   │   │  policies — zero deps
        │   │   │   └──────────────────────┘   │   │   │
        │   │   └──────────────────────────────┘   │   │
        │   └──────────────────────────────────────┘   │
        └──────────────────────────────────────────────┘

   Domain      knows nothing about anyone.
   Application knows Domain + its own Ports (interfaces). NOT infrastructure.
   Infrastructure implements Ports, knows Domain + Application interfaces.
   Interface + Composition are the outer shell that wires it together.
```

**Verified mechanically:** domain imports nothing external; application contains zero `@prisma`/`ioredis`/`bullmq`/`next` imports; only the composition root imports concrete infrastructure. Dependency inversion is real here, not aspirational.

---

## 3. New folder structure

```
src/
  domain/                         # PURE — no framework imports, fully unit-testable
    shared/Money.ts               #   value object (paisa integers, no float drift)
    order/OrderStatus.ts          #   lifecycle ranks + monotonic-transition rule
    order/Order.ts                #   rich entity: applyCourierStatus() decides outcomes
    reconciliation/Reconciliation.ts  # matching + age-based leakage policy
    index.ts

  application/                    # orchestration; depends on domain + ports only
    ports/                        #   INTERFACES the outer layers must satisfy
      OrderRepository.ts          #     UnitOfWork, repositories, inbox
      OutboxPort.ts · CourierGateway.ts · CachePort.ts · QueuePort.ts · Clock.ts
    use-cases/
      IngestWebhook.ts            #   durable ingest (inbox + queue ports)
      ProcessStatusEvent.ts       #   the core: asks domain to decide, runs effects

  infrastructure/                 # ADAPTERS — the only place frameworks live
    persistence/prisma/           #   PrismaUnitOfWork, PrismaOrderRepository, ...
    cache/RedisCacheAdapter.ts
    queue/BullQueueAdapter.ts
    courier/CourierRegistryGateway.ts

  interface/                      # transport adapters (thin)
    http/webhooks/.../route.ts    #   reads request -> calls use case
    worker/statusWorker.ts        #   pulls job -> calls use case

  composition/
    container.ts                  # THE wiring: constructs infra, injects into use cases
```

Each top-level folder is a layer; the folder boundary *is* the architectural boundary.

---

## 4. Layer responsibilities

**Domain** — the business, with no idea the outside world exists. `Money` does arithmetic in integer paisa (float drift impossible). `OrderLifecycle` encodes the monotonic state machine. `Order.applyCourierStatus()` is the heart: given an incoming status it *decides* whether the state changes, whether to notify, whether it's an RTO, whether reconciliation begins — and returns that decision as data, mutating nothing external. This is the logic that was previously untestable; now it needs no database at all.

**Application** — use cases that orchestrate the domain through **ports** (interfaces). `ProcessStatusEvent` loads an order via a repository port, asks the *entity* to decide, then performs the resulting effects (save, enqueue outbox, record RTO, start reconciliation) inside a `UnitOfWork` port. It names no concrete technology. The ports are the seam: the application declares *what* it needs (`OrderRepository`, `OutboxPort`, `CachePort`), not *how* it's provided.

**Infrastructure** — concrete adapters implementing those ports. `PrismaUnitOfWork` adapts Prisma's `$transaction` to the `UnitOfWork` interface; `PrismaOrderRepository` maps rows ↔ the `Order` entity; `RedisCacheAdapter`, `BullQueueAdapter`, `CourierRegistryGateway` likewise. This is the *only* layer importing frameworks, so a technology swap is contained here.

**Interface** — thin transport adapters. The webhook route reads the HTTP request, resolves the org, and delegates to `container.ingestWebhook.execute(...)`. The worker pulls a job and calls `container.processStatusEvent.execute(...)`. No business logic — 38 LOC total.

**Composition root** — the single file that imports concrete classes, constructs them, and injects them into the use cases via their ports. Dependency injection lives *only* here.

---

## 5. How a request flows (unchanged behaviour, layered path)

```
Courier POST → interface/route.ts
   → container.ingestWebhook.execute(orgId, courier, body)      [application]
      → inbox.insertIfNew(...)        [port → PrismaMiscRepositories]
      → queue.enqueueStatusJob(...)   [port → BullQueueAdapter]
   ← 200

worker → container.processStatusEvent.execute(inboxId)          [application]
   → uow.run(ctx => {                 [port → PrismaUnitOfWork → $transaction]
        order = ctx.orders.findByCn() [port → PrismaOrderRepository → Order entity]
        outcome = order.applyCourierStatus(next)   ← DECISION IS DOMAIN
        if outcome.changed: ctx.orders.save(order)
        if outcome.notify:  ctx.outbox.enqueue(...)
        ...
     })
   → cache.invalidateTag(...)         [port → RedisCacheAdapter]
```

Same durable-inbox, same monotonic guard, same transactional outbox, same selective cache busting as the optimised version — only now each step sits in its correct layer and talks through an interface.

---

## 6. What this buys (and the explicit cost)

**Gains**
- **Testable domain.** `Order.applyCourierStatus()` and `ReconciliationPolicy` are pure functions of their inputs — unit tests need no DB, no Redis, no mocks of frameworks. The hardest-won correctness rules (monotonic state, age-based leakage) are now the easiest to test.
- **Swappable infrastructure.** Move off Prisma, or BullMQ→SQS, or Redis→Memcached: write a new adapter, change one line in the composition root. Use cases and domain don't move.
- **Coupling reduced to interfaces.** The application depends on ~6 small ports, not on a sprawling ORM surface. Each port is a clear contract.
- **Separation is structural, not conventional.** The dependency rule is enforceable by a lint/import check (and was verified here), so it won't erode silently.

**Cost (honest)**
- **More files and indirection.** A status update now touches a route, a use case, a port, and an adapter instead of one service function. For a CRUD endpoint that would be over-engineering; for the money-critical core of the product it's the right trade. I did **not** apply this ceremony to simple read endpoints — clean architecture earns its keep on the complex, high-stakes paths, not everywhere.
- **Mapping overhead.** Rows are mapped to entities and back. That's the price of decoupling the domain shape from the table shape; it's deliberate, not waste.

---

## 7. Scope of this refactor

Applied to the **status-processing core** (the product's heart): ingest, the order state machine, reconciliation policy, and their effects. The seller-facing CRUD (orders list, settings) deliberately stays in the simpler Next.js-native style — forcing hexagonal layering onto a list page would add indirection without buying testability that matters. Knowing *where* to stop is part of the discipline; clean architecture is a tool for taming complexity, not a uniform to impose.

---

*The throughline: push the rules inward until the domain is pure, express every external need as a port, implement ports as adapters at the edge, and wire it all in one composition root. The behaviour the couriers and sellers see is byte-for-byte the same — but the business logic is now independent of the machinery that runs it.*
