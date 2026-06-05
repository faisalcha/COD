import { RiskPolicy } from "@/domain/risk/RiskPolicy";
import { RiskSignalProvider, RiskAssessmentStore, decisionForBand, GateDecision } from "../ports/RiskPorts";
import { OutboxPort } from "../ports/OutboxPort";

export interface AssessInput {
  orgId: string;
  orderId: string;
  phone: string;
  customerName: string;
  address: string;
  city: string;
  email?: string | null;
  codAmountPaisa: bigint;
  isCod: boolean;
}

export interface AssessOutput {
  score: number;
  band: string;
  decision: GateDecision;
  reasons: string[];
}

/**
 * Scores a new COD order and routes it:
 *   LOW    -> AUTO_BOOK            (ship normally)
 *   MEDIUM -> AWAIT_CONFIRMATION   (fire WhatsApp confirm via outbox, then hold)
 *   HIGH   -> HOLD_REVIEW          (seller must call / cancel; never auto-book)
 *
 * The WhatsApp confirmation is the single biggest RTO lever: it turns an
 * expensive failure (ship -> refuse -> return, both legs paid) into a cheap one
 * (an unanswered free message). It reuses the existing transactional outbox, so
 * it inherits at-least-once delivery + dedup.
 */
export class AssessOrderRisk {
  constructor(
    private signals: RiskSignalProvider,
    private store: RiskAssessmentStore,
    private outbox: OutboxPort
  ) {}

  async execute(input: AssessInput): Promise<AssessOutput> {
    const ctx = await this.signals.gather({
      orgId: input.orgId, phone: input.phone, address: input.address, city: input.city,
      email: input.email, codAmountPaisa: input.codAmountPaisa, isCod: input.isCod,
    });

    const result = RiskPolicy.score(ctx);
    const decision = decisionForBand(result.band);

    await this.store.save(input.orderId, { ...result, decision });
    await this.store.setOrderGate(input.orderId, decision);

    // Medium band: ask the customer to confirm before we pay courier + fuel.
    if (decision === "AWAIT_CONFIRMATION") {
      await this.outbox.enqueue({
        type: "whatsapp",
        dedupKey: `confirm:${input.orderId}`,
        payload: {
          phone: input.phone,
          template: "order_confirm",
          vars: { name: input.customerName, amount: (Number(input.codAmountPaisa) / 100).toString() },
        },
      });
    }

    return { score: result.score, band: result.band, decision, reasons: result.reasons };
  }
}
