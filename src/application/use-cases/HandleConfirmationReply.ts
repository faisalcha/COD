import { RiskAssessmentStore } from "../ports/RiskPorts";

/**
 * Inbound WhatsApp reply handler for medium-risk orders awaiting confirmation.
 * A clear YES releases the order to AUTO_BOOK; anything else (or timeout, handled
 * by a separate sweep) leaves it held. Idempotent: re-processing the same reply
 * is harmless.
 */
const YES = /^\s*(y|yes|ji|jee|haan|han|haa|ok|okay|confirm|theek|👍|✅)\b/i;

export class HandleConfirmationReply {
  constructor(private store: RiskAssessmentStore) {}

  async execute(orderId: string, replyText: string): Promise<{ confirmed: boolean }> {
    if (YES.test(replyText.trim())) {
      await this.store.setOrderGate(orderId, "AUTO_BOOK");
      return { confirmed: true };
    }
    await this.store.setOrderGate(orderId, "HOLD_REVIEW");
    return { confirmed: false };
  }
}
