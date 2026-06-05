import { RiskContext, RiskResult, RiskBand } from "@/domain/risk/RiskPolicy";

/** History + velocity signals, looked up by the (verified) phone. */
export interface RiskSignalProvider {
  gather(input: {
    orgId: string;
    phone: string;
    address: string;
    city: string;
    email?: string | null;
    codAmountPaisa: bigint;
    isCod: boolean;
  }): Promise<RiskContext>;
}

/** Persists the assessment + sets the order's gate decision. */
export interface RiskAssessmentStore {
  save(orderId: string, result: RiskResult & { decision: GateDecision }): Promise<void>;
  setOrderGate(orderId: string, decision: GateDecision): Promise<void>;
}

/** What happens to the order after scoring. */
export type { GateDecision } from "@/domain/order/BookingGate";
import type { GateDecision } from "@/domain/order/BookingGate";

export const decisionForBand = (band: RiskBand): GateDecision =>
  band === "LOW" ? "AUTO_BOOK" : band === "MEDIUM" ? "AWAIT_CONFIRMATION" : "HOLD_REVIEW";
