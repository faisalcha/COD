/**
 * Pure COD fraud / RTO risk scoring. No I/O — the application layer gathers the
 * signals (history lookups, etc.) and hands them in as a RiskContext; this
 * function only decides. Fully unit-testable without a DB.
 *
 * Design notes for Pakistan COD:
 * - Phone is the backbone: SIMs are biometrically verified, so a repeat-offender
 *   phone is a real signal, not a throwaway. Weighted heaviest.
 * - Email is a weak secondary signal — present-and-established slightly lowers
 *   risk; absence is neutral (most COD buyers don't give one). Never a blocker.
 * - We score 0..100 and buck et into LOW / MEDIUM / HIGH. The routing (auto-book /
 *   confirm-via-WhatsApp / hold) lives in the use case, not here.
 */

export type RiskBand = "LOW" | "MEDIUM" | "HIGH";

export interface RiskContext {
  // Customer history keyed on the (verified) phone — the strongest signal.
  priorDelivered: number;     // successfully delivered COD orders for this phone
  priorRto: number;           // returned-to-origin orders for this phone
  priorFraud: number;         // orders explicitly tagged FRAUD_SUSPECTED
  // This order
  codAmountPaisa: bigint;     // 0 for prepaid
  isCod: boolean;
  orgAvgCodPaisa: bigint;     // seller's average COD ticket, for anomaly scaling
  // Phone quality (computed by infra from normalizePkPhone + checks)
  phoneValid: boolean;        // canonical +92 3XXXXXXXXX mobile
  phoneIsLandline: boolean;   // COD needs a reachable mobile for the delivery call
  // Address quality
  addressLength: number;      // trimmed length of the shipping address
  addressHasAreaMarker: boolean; // contains block/sector/street/phase/house markers
  cityPresent: boolean;
  // Email (weak secondary)
  emailPresent: boolean;
  emailLooksReal: boolean;    // has @, domain with a dot, not obviously disposable
  // Velocity (from storefront/order stream)
  ordersFromPhoneLastHour: number;
  ordersToAddressLast24h: number;
}

export interface RiskResult {
  score: number;              // 0..100, higher = riskier
  band: RiskBand;
  reasons: string[];          // human-readable, surfaced to the seller
}

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

export const RiskPolicy = {
  // Thresholds are intentionally conservative — the dangerous error is a false
  // positive (blocking a real customer). Start by leaning to "confirm" over
  // "block"; tune against real RTO data before tightening.
  MEDIUM_AT: 35,
  HIGH_AT: 70,

  band(score: number): RiskBand {
    if (score >= RiskPolicy.HIGH_AT) return "HIGH";
    if (score >= RiskPolicy.MEDIUM_AT) return "MEDIUM";
    return "LOW";
  },

  score(ctx: RiskContext): RiskResult {
    // Prepaid orders carry no COD-refusal risk — the whole fraud model is about
    // cash that never gets collected. Short-circuit to LOW.
    if (!ctx.isCod) return { score: 0, band: "LOW", reasons: ["Prepaid — no COD risk"] };

    let score = 0;
    const reasons: string[] = [];
    const totalPrior = ctx.priorDelivered + ctx.priorRto;

    // 1) Customer history — the strongest signal.
    if (ctx.priorFraud > 0) {
      score += 45; reasons.push(`${ctx.priorFraud} prior order(s) flagged as fraud`);
    }
    if (totalPrior === 0) {
      // First-time COD customer: mildly risky, not damning.
      score += 12; reasons.push("First-time customer (no delivery history)");
    } else {
      const rtoRate = ctx.priorRto / totalPrior;
      if (rtoRate >= 0.5 && ctx.priorRto >= 2) {
        score += 40; reasons.push(`High RTO history: ${ctx.priorRto}/${totalPrior} returned`);
      } else if (rtoRate >= 0.3) {
        score += 22; reasons.push(`Elevated RTO history: ${ctx.priorRto}/${totalPrior} returned`);
      } else if (ctx.priorDelivered >= 3 && ctx.priorRto === 0) {
        // Proven good customer — actively de-risk.
        score -= 20; reasons.push(`Trusted: ${ctx.priorDelivered} clean deliveries`);
      }
    }

    // 2) Phone quality.
    if (!ctx.phoneValid) { score += 25; reasons.push("Phone number not a valid PK mobile"); }
    if (ctx.phoneIsLandline) { score += 15; reasons.push("Landline given for COD (no delivery-call reach)"); }

    // 3) Address quality — bad addresses are a top RTO cause.
    if (ctx.addressLength < 15) { score += 18; reasons.push("Address looks too short/incomplete"); }
    if (!ctx.addressHasAreaMarker) { score += 8; reasons.push("Address missing block/sector/street marker"); }
    if (!ctx.cityPresent) { score += 10; reasons.push("City missing"); }

    // 4) Order-value anomaly — high-value COD is higher risk.
    if (ctx.orgAvgCodPaisa > 0n) {
      const ratio = Number(ctx.codAmountPaisa) / Number(ctx.orgAvgCodPaisa);
      if (ratio >= 4) { score += 18; reasons.push("COD value far above store average"); }
      else if (ratio >= 2.5) { score += 10; reasons.push("COD value well above store average"); }
    }

    // 5) Velocity — bursts signal pranks / sabotage waves.
    if (ctx.ordersFromPhoneLastHour >= 3) { score += 20; reasons.push("Multiple orders from this phone within an hour"); }
    if (ctx.ordersToAddressLast24h >= 4) { score += 12; reasons.push("Many orders to this address in 24h"); }

    // 6) Email — weak secondary; only ever *reduces* risk slightly when real.
    if (ctx.emailPresent && ctx.emailLooksReal) { score -= 5; reasons.push("Verified-looking email on file"); }

    score = clamp(score);
    if (reasons.length === 0) reasons.push("No risk signals");
    return { score, band: RiskPolicy.band(score), reasons };
  },
};
