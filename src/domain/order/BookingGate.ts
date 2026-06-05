/** The risk gate that controls whether an order may be booked with a courier. */
export type GateDecision = "AUTO_BOOK" | "AWAIT_CONFIRMATION" | "HOLD_REVIEW";

/**
 * The booking path MUST consult this — scoring is advisory without it.
 * Pure domain: no framework or application imports.
 */
export const BookingGate = {
  canBook(gate: GateDecision): boolean {
    return gate === "AUTO_BOOK";
  },
  blockReason(gate: GateDecision): string | null {
    if (gate === "AWAIT_CONFIRMATION") return "Awaiting customer confirmation (medium risk).";
    if (gate === "HOLD_REVIEW") return "Held for manual review (high risk).";
    return null;
  },
};
