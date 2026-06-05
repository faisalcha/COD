import type { PrismaClient, Prisma } from "@prisma/client";
import { ReconRepo, MatchWrite } from "@/application/ports/RemittancePorts";

export class PrismaReconRepo implements ReconRepo {
  constructor(private prisma: PrismaClient) {}

  async findExpectedByCns(orgId: string, cns: string[]) {
    const rows = await this.prisma.reconciliation.findMany({
      where: { orgId, cn: { in: cns } }, select: { cn: true, codExpected: true },
    });
    const m = new Map<string, bigint>();
    for (const r of rows) m.set(r.cn, BigInt(Math.round(Number(r.codExpected) * 100)));
    return m;
  }

  // R2: one statement per chunk via a CASE-based UPDATE ... FROM (VALUES ...).
  // Replaces N round-trips with one. Scoped to (orgId, cn) so it can never
  // touch another tenant's rows (R3).
  async batchUpdateMatches(orgId: string, writes: MatchWrite[]) {
    if (writes.length === 0) return 0;
    const values = writes
      .map((w) => Prisma.sql`(${w.cn}, ${(Number(w.remittedPaisa) / 100).toString()}::decimal, ${w.status}, ${(Number(w.variancePaisa) / 100).toString()}::decimal, ${w.date})`);
    const res = await this.prisma.$executeRaw`
      UPDATE "Reconciliation" AS r
      SET "amountRemitted" = v.amt,
          "matchStatus"    = v.status::"MatchStatus",
          "variance"       = v.var,
          "remittanceDate" = v.dt
      FROM (VALUES ${Prisma.join(values)}) AS v(cn, amt, status, var, dt)
      WHERE r."cn" = v.cn AND r."orgId" = ${orgId}`;
    return res;
  }

  // R5: bounded sweep — at most `limit` rows per call; caller loops until drained.
  async sweepLeakage(orgId: string, cutoff: Date, limit: number) {
    const res = await this.prisma.$executeRaw`
      UPDATE "Reconciliation" SET "matchStatus" = 'DELIVERED_UNREMITTED'
      WHERE "id" IN (
        SELECT r."id" FROM "Reconciliation" r
        JOIN "Order" o ON o."id" = r."orderId"
        WHERE r."orgId" = ${orgId} AND r."matchStatus" = 'PENDING' AND o."statusAt" < ${cutoff}
        LIMIT ${limit}
      )`;
    return res;
  }
}
