# Risk module — required integration points

Two call sites must be wired for the risk gate to take effect. Everything else
(domain, ports, use cases, adapters, schema) is already merged and wired in the
composition root as `container.assessOrderRisk` and `container.handleConfirmationReply`.

## 1. At order creation — score every new COD order

Call right after an order row is created, in BOTH paths:
- manual order create (your dashboard "New order" handler), and
- Shopify intake: `src/infrastructure/shopify/PrismaOrderIntake.ts` (after the `create`).

```ts
await container.assessOrderRisk.execute({
  orgId, orderId, phone, customerName, address, city, email,
  codAmountPaisa, isCod: paymentType === "COD",
});
// This sets order.gate to AUTO_BOOK / AWAIT_CONFIRMATION / HOLD_REVIEW
// and, for medium risk, enqueues the WhatsApp "order_confirm" message.
```

## 2. At booking — honour the gate (THE critical change)

Wherever the courier-booking happens, refuse unless the gate allows it:

```ts
import { BookingGate } from "@/domain/order/BookingGate";

const order = await db.order.findUnique({ where: { id: orderId }, select: { gate: true } });
if (!BookingGate.canBook(order.gate)) {
  return { ok: false, reason: BookingGate.blockReason(order.gate) };
}
// ... proceed to book the courier
```

## 3. Inbound WhatsApp reply → release medium-risk orders

Route the BSP's inbound-reply webhook to:
```ts
await container.handleConfirmationReply.execute(orderId, replyText);
// "YES" -> gate = AUTO_BOOK (now bookable); otherwise -> HOLD_REVIEW
```
(Map the inbound message back to its orderId via the `confirm:${orderId}` dedupKey
or your BSP's context/correlation field.)

## 4. Timeout sweep (recommended, not included)

Add a cron worker (same pattern as the reaper) that moves orders sitting in
AWAIT_CONFIRMATION past N hours to HOLD_REVIEW (or auto-cancel per seller pref).
