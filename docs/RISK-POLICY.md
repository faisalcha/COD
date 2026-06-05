# RiskPolicy — Fake-Order Detection & RTO Reduction

*A pre-dispatch COD risk-scoring module for the unified codebase. It scores each new COD order at creation, then routes it: low-risk ships normally, medium-risk triggers a WhatsApp confirmation before booking, high-risk holds for the seller. Built the same way as the Shopify adapter — pure domain policy, a signal-gathering port, use cases that reuse the existing outbox.*

---

## 1. What this adds vs. what already existed

The codebase already had **reactive** fraud handling: `RtoLog` with a `FRAUD_SUSPECTED` reason and repeat-offender history. That reduces *future* RTO from known-bad customers but does nothing to stop a fake order on its way out the door.

This module adds the **proactive** half: catch risky orders *before* you pay courier + fuel. The expensive failure (ship → refuse → return, both legs paid) becomes a cheap one (an unanswered free WhatsApp message).

---

## 2. The model

**Score 0–100 at order creation, bucket into bands, route by band:**

| Band | Score | Decision | What happens |
|---|---|---|---|
| LOW | 0–34 | `AUTO_BOOK` | ships normally |
| MEDIUM | 35–69 | `AWAIT_CONFIRMATION` | WhatsApp "reply YES to confirm" → books on YES, holds otherwise |
| HIGH | 70–100 | `HOLD_REVIEW` | never auto-books; seller calls or cancels |

The **medium-band WhatsApp confirmation is the single biggest RTO lever** — it filters impulse/prank/fake orders at near-zero cost, using the outbox that already exists. That's where most of the RTO reduction comes from.

---

## 3. Signals (and why phone leads)

Per the identity discussion: **phone is the backbone** because Pakistani SIMs are biometrically verified to a CNIC at point of sale — a repeat-offender number is a real signal, not a throwaway. **Email is a weak secondary** (most COD buyers don't give one; trivially faked) — it can only *lower* risk slightly when real, never block. **CNIC is deliberately excluded** — high legal/breach liability, unverifiable without NADRA access, and a conversion-killer; left for a later, gated, opt-in decision.

Signals used, by weight:
- **Customer history (strongest):** prior fraud flags (+45), high RTO rate (+40), elevated RTO (+22); proven-good customers (3+ clean deliveries, 0 RTO) get **−20** (actively de-risked).
- **Phone quality:** not a valid PK mobile (+25), landline for COD (+15).
- **Address quality:** too short (+18), no block/sector/street marker (+8), city missing (+10).
- **Order-value anomaly:** ≥4× store avg (+18), ≥2.5× (+10).
- **Velocity:** 3+ orders from one phone in an hour (+20), 4+ to one address in 24h (+12).
- **Email (weak):** real-looking, non-disposable email (−5).
- **Prepaid orders short-circuit to LOW (score 0)** — no cash-refusal risk exists.

Traced sample scores (validating the bands): trusted repeat customer → 0 (LOW); first-timer with a thin address → 20 (LOW); bad-phone + short-address + high-value → 91 (HIGH); prior fraud + 3 RTOs → 85 (HIGH); prepaid → 0 (LOW).

---

## 4. Architecture (dependency rule intact)

```
domain/risk/RiskPolicy.ts          PURE scoring: RiskContext -> {score, band, reasons}
                                   zero imports; unit-testable without a DB
application/
  ports/RiskPorts.ts               RiskSignalProvider, RiskAssessmentStore, GateDecision
  use-cases/
    AssessOrderRisk.ts             gather signals -> score -> persist -> route (outbox on MEDIUM)
    HandleConfirmationReply.ts     customer "YES" -> release to AUTO_BOOK; else HOLD
infrastructure/persistence/
  PrismaRiskSignalProvider.ts      history/velocity queries + phone/address/email quality
  PrismaRiskAssessmentStore.ts     persists assessment + sets order gate
prisma/risk-additions.prisma       RiskAssessment model + RiskBand/GateDecision enums + Order.gate
```

Verified mechanically: domain pure (zero imports), application framework-free, and the medium-band confirmation **reuses the existing `OutboxPort`** rather than introducing a new notification path — so it inherits at-least-once delivery and dedup.

---

## 5. Where it plugs into the order flow

```
Order created (manual / Shopify intake)
   │
   ▼
AssessOrderRisk.execute()           ← NEW: score + route
   │  LOW  -> gate = AUTO_BOOK
   │  MED  -> gate = AWAIT_CONFIRMATION + WhatsApp "order_confirm" (outbox)
   │  HIGH -> gate = HOLD_REVIEW
   ▼
Booking use case  ── refuses unless order.gate == AUTO_BOOK ──►  courier booked
   ▲
HandleConfirmationReply()  ← customer replies YES -> gate = AUTO_BOOK -> books
```

**One required change to existing code:** the courier-booking use case must check `order.gate === "AUTO_BOOK"` before booking, and refuse otherwise. That's the gate that makes the whole thing effective — without it, scoring is advisory only.

---

## 6. Wiring (composition root)

```ts
import { AssessOrderRisk } from "@/application/use-cases/AssessOrderRisk";
import { HandleConfirmationReply } from "@/application/use-cases/HandleConfirmationReply";
import { PrismaRiskSignalProvider } from "@/infrastructure/persistence/PrismaRiskSignalProvider";
import { PrismaRiskAssessmentStore } from "@/infrastructure/persistence/PrismaRiskAssessmentStore";

const riskSignals = new PrismaRiskSignalProvider(prisma);
const riskStore   = new PrismaRiskAssessmentStore(prisma);

export const risk = {
  assess: new AssessOrderRisk(riskSignals, riskStore, /* existing */ outboxAdapter),
  handleReply: new HandleConfirmationReply(riskStore),
};
```

Call `risk.assess.execute(...)` at the end of order intake (both manual creation and `ImportShopifyOrder`). Route inbound WhatsApp replies to `risk.handleReply.execute(orderId, text)`.

---

## 7. Tuning & operational notes

- **Thresholds (`MEDIUM_AT=35`, `HIGH_AT=70`) are intentionally conservative.** The dangerous error is the false positive — blocking a real customer is lost revenue and a bad experience. Start lenient (lean to "confirm" over "block") and tighten against real RTO data.
- **A timeout sweep is needed** (not included here): orders sitting in `AWAIT_CONFIRMATION` past N hours with no reply should move to `HOLD_REVIEW` (or auto-cancel per seller preference). A small cron worker, same pattern as the reaper.
- **Add an `order_confirm` WhatsApp template** at the BSP and as a utility template.
- **Feedback loop:** when a held/shipped order is later tagged `FRAUD_SUSPECTED`, that raises the phone's future score automatically (it's already a counted signal).
- **Denormalization (optional, later):** the history lookups are 6 small indexed queries per order; if order-create latency matters at scale, cache per-phone counters on a customer record so scoring is one read.

---

## 8. Honest caveats

- **Not compiled or run here** — no Node/Postgres in the environment. The scoring logic was validated by tracing the band math (results above); the Prisma adapters and wiring need a real `prisma generate` + `tsc` pass. The `Order.gate` column and `RiskAssessment` model must be migrated, and the booking use case updated to honour the gate.
- **No scoring catches everything.** This reduces RTO; it doesn't eliminate it. The weights are a sensible starting point, not a calibrated model — treat them as v1 and tune on your own data.
- **The signal quality depends on your data.** Velocity and address checks are only as good as what the storefront captures; thin order data weakens the score. Phone history is the dependable core regardless.
