import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { cached } from "@/lib/cache";

const IN_TRANSIT = new Set(["BOOKED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"]);

async function loadKpis(orgId: string) {
  const [orderGroups, rtoCount, reconSums] = await Promise.all([
    // ONE query replaces three separate COUNTs. Group by status, tally in JS.
    db.order.groupBy({ by: ["status"], where: { orgId }, _count: { _all: true } }),
    db.rtoLog.count({ where: { orgId } }),
    db.reconciliation.groupBy({
      by: ["matchStatus"],
      where: { orgId, matchStatus: { in: ["PENDING", "DELIVERED_UNREMITTED"] } },
      _sum: { codExpected: true },
    }),
  ]);

  let inTransit = 0, delivered = 0, total = 0;
  for (const g of orderGroups) {
    const c = g._count._all;
    total += c;
    if (g.status === "DELIVERED") delivered += c;
    else if (IN_TRANSIT.has(g.status)) inTransit += c;
  }

  const sumFor = (s: string) =>
    (reconSums.find((g) => g.matchStatus === s)?._sum.codExpected ?? new Prisma.Decimal(0)).toString();

  return {
    inTransit, delivered, total,
    rtoRate: total ? Math.round((rtoCount / total) * 100) : 0,
    outstanding: sumFor("PENDING"),
    leakage: sumFor("DELIVERED_UNREMITTED"),
  };
}

export function dashboardKpis(orgId: string) {
  return cached(`dash:${orgId}`, 30, () => loadKpis(orgId), { tags: [`org:${orgId}`] });
}
