import type { Prisma } from "@prisma/client";
import { ReconciliationRepository, RtoLogRepository, InboxRepository } from "@/application/ports/OrderRepository";
import { OutboxPort, OutboxEffect } from "@/application/ports/OutboxPort";

/** Groups the smaller repositories sharing one transaction client. */
export class PrismaMiscRepositories
  implements ReconciliationRepository, RtoLogRepository, InboxRepository, OutboxPort {
  constructor(private tx: Prisma.TransactionClient) {}

  // ReconciliationRepository
  async ensurePending(orgId: string, orderId: string, cn: string, expectedPaisa: bigint) {
    await this.tx.reconciliation.upsert({
      where: { orderId },
      create: { orgId, orderId, cn, codExpected: (Number(expectedPaisa) / 100).toString(), matchStatus: "PENDING" },
      update: {},
    });
  }

  // RtoLogRepository
  async record(orgId: string, orderId: string, courier: string) {
    await this.tx.rtoLog.create({ data: { orgId, orderId, courier: courier as any, reason: "OTHER" } });
  }

  // OutboxPort
  async enqueue(effect: OutboxEffect) {
    await this.tx.outbox.create({
      data: { type: effect.type, dedupKey: effect.dedupKey, payload: effect.payload as any, status: "PENDING" },
    });
  }

  // InboxRepository
  async insertIfNew(orgId: string, courier: string, hash: string, payload: unknown) {
    try {
      const row = await this.tx.webhookInbox.create({
        data: { orgId, courier: courier as any, hash, payload: payload as any, status: "PENDING" },
        select: { id: true },
      });
      return row.id;
    } catch { return null; }
  }
  async load(id: string) {
    const r = await this.tx.webhookInbox.findUnique({
      where: { id }, select: { id: true, orgId: true, courier: true, payload: true, status: true },
    });
    return r ? { id: r.id, orgId: r.orgId, courier: r.courier as string, payload: r.payload, done: r.status === "DONE" } : null;
  }
  async markDone(id: string, note?: string) {
    await this.tx.webhookInbox.update({ where: { id }, data: { status: "DONE", note } });
  }
}
