# Shopify Adapter — Build & Integration Guide

*The Shopify integration for COD Autopilot, built as an adapter onto the existing clean-architecture core. It adds Shopify as an inbound order **channel** and an outbound **fulfillment write-back** — without changing the domain, reconciliation, RTO, or courier layers. Stage 1 of the platform plan.*

---

## 1. What it does (the two flows)

**Inbound — orders land on the spine.**
A Shopify store installs the app → we register `orders/create` + `orders/updated` webhooks → each order is HMAC-verified, mapped to the system's `Order` shape (with PK phone normalisation and COD detection), and upserted onto the existing order spine as `channel = "shopify"`, `status = NEW`. From there it flows through the *exact same* booking → status → reconciliation → RTO pipeline as a manually-created order. **Nothing downstream knows or cares that it came from Shopify.**

**Outbound — tracking flows back.**
When our system books a courier and gets a consignment number, an outbox effect (`type: "shopify_fulfillment"`) fires `fulfillmentCreateV2` against the Shopify Admin API, attaching the courier tracking number + URL and notifying the customer natively in Shopify. It rides the existing transactional outbox, so it inherits at-least-once delivery and dedup.

```
Shopify store ──orders/create──▶ [HMAC] ──▶ map ──▶ Order spine (channel=shopify, NEW)
                                                          │
                                              existing pipeline: book → status → reconcile
                                                          │ (courier CN obtained)
Shopify order ◀── fulfillmentCreateV2 ◀── outbox ◀───────┘   (tracking + notify buyer)
```

---

## 2. Why it's an adapter, not a rewrite

The clean-architecture core already starts from *"a confirmed order exists."* Shopify is just a new way for one to arrive. Concretely:

- **Domain** (`Order`, reconciliation policy, state machine) — **unchanged.**
- **Application** — three new use cases (`ImportShopifyOrder`, `ConnectShopifyStore`, `PushFulfillmentToShopify`) and a pure `mapShopifyOrder` function. All framework-free (verified: no Prisma/Next/crypto imports in the application layer).
- **Infrastructure** — Shopify-specific adapters (HMAC verifier, Admin API client, OAuth client, encrypted connection store, order intake). The only layer touching crypto/HTTP/Prisma.
- **Interface** — four thin routes (install, callback, orders webhook, uninstall).

Adding the *next* channel (WooCommerce, Stage 2) repeats this pattern: a mapper + an intake call. The spine doesn't move.

---

## 3. File map

```
application/
  ports/ShopifyPorts.ts              # interfaces: connection store, admin API, verifier, intake
  use-cases/
    mapShopifyOrder.ts               # PURE: Shopify JSON -> InboundOrder (PK phone, COD detect)
    ImportShopifyOrder.ts            # orders/* webhook -> spine
    ConnectShopifyStore.ts           # OAuth token exchange + webhook registration
    PushFulfillmentToShopify.ts      # courier CN -> Shopify fulfillment
infrastructure/shopify/
  ShopifyHmacVerifier.ts             # webhook + OAuth HMAC (constant-time) — security boundary
  ShopifyAdminClient.ts              # GraphQL fulfillmentCreateV2 write-back
  ShopifyOAuthClient.ts              # token exchange, webhook registration, install URL
  PrismaShopifyConnectionStore.ts    # AES-256-GCM encrypted token storage
  PrismaOrderIntake.ts               # InboundOrder -> Order spine (idempotent upsert)
interface/shopify/
  install-route.ts                   # GET /api/shopify/install?shop=
  callback-route.ts                  # GET /api/shopify/callback
  orders-webhook-route.ts            # POST /api/shopify/webhooks/orders-create|updated
  uninstall-webhook-route.ts         # POST /api/shopify/webhooks/app-uninstalled
composition/shopify.ts               # wiring + signed-state CSRF
prisma/shopify-additions.prisma      # ShopifyConnection model
```

---

## 4. OAuth scopes requested

| Scope | Why |
|---|---|
| `read_orders` | ingest orders for reconciliation |
| `read_fulfillments` / `write_fulfillments` | write tracking back |
| `read_assigned_fulfillment_orders` / `write_assigned_fulfillment_orders` | required by `fulfillmentCreateV2` |

Minimal by design — no customer-PII-beyond-order, no product/inventory write. Smaller scope = faster App Store review and more merchant trust.

## 5. Webhooks subscribed

`orders/create`, `orders/updated` (order intake), `app/uninstalled` (cleanup). Add `orders/cancelled` in a fast-follow to auto-handle cancellations.

---

## 6. Security (the parts that must not be skipped)

1. **Webhook HMAC, before anything.** Every inbound webhook recomputes HMAC-SHA256 over the **raw** body and compares constant-time to `X-Shopify-Hmac-Sha256`. Without this, anyone could POST fake "delivered/paid" orders. Verified present in all inbound routes.
2. **OAuth HMAC + signed state.** The callback verifies Shopify's query HMAC *and* our own signed `state` token (carrying `orgId`), blocking CSRF and shop-spoofing during install.
3. **Tokens encrypted at rest.** Access tokens are AES-256-GCM encrypted in `ShopifyConnection.accessToken` (key from `SHOPIFY_TOKEN_KEY`), never stored plaintext.
4. **Idempotent intake.** Orders upsert on `(orgId, externalId)`, so Shopify's at-least-once webhook retries and `orders/updated` re-sends never duplicate or clobber an in-flight booking.

---

## 7. Pakistan-specific mapping logic

Because **Shopify Payments isn't available in Pakistan**, COD shows up as a manual/offline gateway, not a card charge. `mapShopifyOrder`:
- **COD detection:** flags COD when the gateway name looks cash/manual/offline, *or* when the order is unpaid/pending with no online gateway — then sets `codAmount = order total`. This is the whole reason the Shopify segment is high-value for us, encoded in one function.
- **Phone normalisation:** `03xx`, `+923xx`, `0092…`, bare `3xxxxxxxxx` → canonical `+92…` (couriers + WhatsApp need E.164).

Both are pure and unit-testable without Shopify or a DB.

---

## 8. Environment variables

```
SHOPIFY_API_KEY=        # app client id
SHOPIFY_API_SECRET=     # used for HMAC (webhook + OAuth) and state signing
SHOPIFY_TOKEN_KEY=      # 32-byte hex — AES key for token encryption at rest
APP_URL=                # public HTTPS base (webhook + callback URLs)
```

---

## 9. Install → first reconciliation (merchant journey)

1. Merchant clicks **Connect Shopify** in settings → `/api/shopify/install?shop=acme.myshopify.com`.
2. Shopify consent screen → callback → token stored, webhooks registered.
3. New orders flow in automatically as `NEW`; the merchant books couriers as before.
4. Booking → tracking is written back to Shopify (buyer notified).
5. Courier remittance → reconciliation flags matched/short/leaked — **the value the booking-only Shopify apps don't provide.**

---

## 10. Pre-launch checklist (honest gaps)

This is the integration skeleton — production-correct in shape, but the following must be done before it's live, and **none of it is runtime-verified here** (no Node/Shopify sandbox in this environment):

- [ ] Wire `requireOrgFromSession()` to the app's real auth (stubbed to a global now).
- [ ] Wire the `shopify_fulfillment` outbox effect into the existing outbox dispatcher.
- [ ] Run `prisma migrate` for `ShopifyConnection`; generate client; resolve types.
- [ ] Add **GDPR mandatory webhooks** (`customers/data_request`, `customers/redact`, `shop/redact`) — required for App Store approval.
- [ ] Verify the `fulfillmentCreateV2` flow against a real dev store (fulfillment-order ID resolution is the fiddly part; confirm against current API version).
- [ ] Confirm tracking URL formats per courier (the map has placeholders).
- [ ] Test against a real PK COD order to confirm gateway-name → COD detection matches what Shopify actually sends.
- [ ] App Store listing: lead with **reconciliation**, not booking (per the positioning analysis).

---

*The adapter is deliberately thin and the security boundary is explicit. It makes the Shopify segment reachable — but the reason a merchant keeps it is the reconciliation engine behind it, which this adapter simply feeds.*
