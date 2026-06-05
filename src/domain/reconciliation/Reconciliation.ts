import { Money } from "../shared/Money";

export type MatchStatus = "PENDING" | "MATCHED" | "SHORT" | "OVER" | "DELIVERED_UNREMITTED";

/** Pure reconciliation rules — no I/O, fully unit-testable. */
export const ReconciliationPolicy = {
  /** Classify a single remittance against the expected COD amount. */
  classify(expected: Money, remitted: Money): { status: Exclude<MatchStatus, "PENDING" | "DELIVERED_UNREMITTED">; variance: Money } {
    const variance = expected.minus(remitted);
    if (variance.gt(Money.zero())) return { status: "SHORT", variance };
    if (variance.lt(Money.zero())) return { status: "OVER", variance };
    return { status: "MATCHED", variance };
  },

  /**
   * Leakage is AGE-based (production-critical fix): a delivered COD parcel is
   * "leaked" only once it has been pending longer than the settlement grace
   * window — never because it was absent from one partial remittance batch.
   */
  isLeaked(deliveredAt: Date, now: Date, graceDays: number): boolean {
    return now.getTime() - deliveredAt.getTime() > graceDays * 86_400_000;
  },
};
