# COD Autopilot — Unified Codebase (v2)

COD fulfilment, tracking, **reconciliation**, and RTO recovery for Pakistani e-commerce.
Channel-agnostic core (manual / Shopify / extensible), durable & idempotent, clean architecture.

This repo **unifies** every feature built across the product's development into one consistent
structure: the MVP, the refactor, the scale layer (durable inbox + transactional outbox),
the production bug-fixes (monotonic status, age-based leakage, atomic booking), the clean
architecture, the optimised hot paths, the remittance reconciliation engine, and the Shopify adapter.

## Layered architecture (dependency rule: inward only)

```
src/
  domain/                  PURE business rules — no framework imports
    shared/Money.ts        value object (integer paisa, no float drift)
    order/                 Order entity + monotonic lifecycle state machine
    reconciliation/        classify + age-based leakage + remittance policy
  application/             use cases + ports (interfaces). framework-free
    ports/                 OrderRepository, Outbox, CourierGateway, Cache, Queue,
                           Clock, Shopify, Remittance
    use-cases/             IngestWebhook, ProcessStatusEvent, ImportRemittance,
                           ImportShopifyOrder, ConnectShopifyStore,
                           PushFulfillmentToShopify, mapShopifyOrder
  infrastructure/          adapters — ONLY layer importing Prisma/Redis/BullMQ/crypto/HTTP
    persistence/           Prisma UnitOfWork, repositories, remittance/recon repos, db
    cache/                 Redis read-through (stampede-safe, tag invalidation) + rate limiter
    queue/                 BullMQ adapter
    courier/               courier registry gateway (PostEx, Leopards, ...)
    notification/          WhatsApp BSP (mock-capable)
    shopify/               HMAC verifier, Admin API, OAuth, encrypted token store, intake
  interface/               thin transport
    http/api/              courier webhook, shopify (install/callback/webhooks), reconciliation
    worker/                status processor + outbox dispatcher + reaper
  composition/             container.ts — the ONLY place wiring concrete adapters to ports
  web/                     Next.js dashboard (auth, orders, reconciliation, settings) + UI kit
  lib/                     compatibility shims bridging web pages to unified locations
```

## Feature inventory (what's implemented)

- **Order spine** — channel-agnostic; orders from manual entry or Shopify land identically.
- **Courier booking (S1)** — atomic claim prevents double-booking; multi-courier via registry.
- **Status ingestion (S2)** — durable persist-then-process inbox, idempotent, monotonic state
  machine (never regresses DELIVERED), customer WhatsApp updates via transactional outbox.
- **RTO capture (S4)** — reason logging + repeat-offender flagging.
- **Fake-order / RTO risk scoring** — pre-dispatch RiskPolicy scores each COD order;
  low auto-books, medium fires a WhatsApp confirmation (via outbox), high holds for review.
  The booking path honours `order.gate`. Phone-history led; email weak-secondary; no CNIC.
- **COD reconciliation (S5)** — remittance import (idempotent/resumable, chunked, batched),
  matched/short/over classification, **age-based leakage** detection.
- **Reporting** — cached, DB-aggregated dashboard KPIs (in-transit, RTO rate, leakage).
- **Scale** — durable inbox, transactional outbox, reaper, rate limiting, Redis cache.
- **Shopify adapter** — OAuth install, HMAC-verified order webhooks, fulfillment write-back.
- **Web dashboard** — auth, orders, order detail, reconciliation, settings + accessible UI kit.

## Run

```bash
cp .env.example .env
docker compose up --build
docker compose exec web npx prisma db push
docker compose exec web npx prisma db seed     # demo@store.pk / password123
# open http://localhost:3000
```

Mock mode (COURIER_MOCK / BSP_MOCK = true) runs the full order→book→status→reconcile flow with
no external credentials. Simulate a courier push:
```bash
curl -X POST http://localhost:3000/api/webhooks/courier/<webhookId>/POSTEX \
  -H 'Content-Type: application/json' \
  -d '{"trackingNumber":"PE123","transactionStatus":"Delivered","updatedAt":"2026-06-01T10:00:00Z"}'
```

## Important: this is a unified *source* tree, not a runtime-verified build

This environment has no Node/Postgres/Redis, so the codebase has **not been compiled or run**.
It is assembled to be internally consistent — dependency rule verified mechanically (domain pure,
application framework-free, composition resolves), web imports resolved under the configured path
aliases — but the acceptance gate is a real `npm install && prisma generate && tsc --noEmit && next build`.
Known follow-ups: wire `requireOrgFromSession` (Shopify) to real auth; add GDPR-mandatory Shopify
webhooks before App Store submission; run a live courier/Shopify sandbox test.

See `docs/` for the per-feature design history (architecture, scale, clean-arch, debugging,
performance, Shopify adapter, and the platform-prioritisation research).
