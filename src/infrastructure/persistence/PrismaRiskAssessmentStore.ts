import type { PrismaClient } from "@prisma/client";
import { RiskAssessmentStore, GateDecision } from "@/application/ports/RiskPorts";
import { RiskResult } from "@/domain/risk/RiskPolicy";

export class PrismaRiskAssessmentStore implements RiskAssessmentStore {
  constructor(private prisma: PrismaClient) {}

  async save(orderId: string, result: RiskResult & { decision: GateDecision }) {
    await this.prisma.riskAssessment.upsert({
      where: { orderId },
      create: { orderId, score: result.score, band: result.band, decision: result.decision, reasons: result.reasons },
      update: { score: result.score, band: result.band, decision: result.decision, reasons: result.reasons },
    });
  }

  async setOrderGate(orderId: string, decision: GateDecision) {
    await this.prisma.order.update({ where: { id: orderId }, data: { gate: decision } });
  }
}
