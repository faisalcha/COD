import type { PrismaClient } from "@prisma/client";
import { RemittanceRepo } from "@/application/ports/RemittancePorts";

export class PrismaRemittanceRepo implements RemittanceRepo {
  constructor(private prisma: PrismaClient) {}

  // R1: idempotency that ENABLES recovery. Insert-or-get on fingerprint; only a
  // DONE run short-circuits. A PENDING run (prior crash) is resumed.
  async startOrResumeRun(orgId: string, fingerprint: string, lineCount: number) {
    const existing = await this.prisma.remittanceRun.findUnique({
      where: { fingerprint }, select: { id: true, status: true },
    });
    if (existing) return { runId: existing.id, alreadyDone: existing.status === "DONE" };
    const created = await this.prisma.remittanceRun.create({
      data: { orgId, fingerprint, lineCount, status: "PENDING", summary: {} },
      select: { id: true },
    });
    return { runId: created.id, alreadyDone: false };
  }

  async completeRun(runId: string, summary: object) {
    await this.prisma.remittanceRun.update({ where: { id: runId }, data: { status: "DONE", summary } });
  }
}
