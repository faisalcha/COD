// Read-model used by the dashboard exceptions page. Writes go through the
// ImportRemittance use case; this is a thin query helper for display.
import { db } from "@/infrastructure/persistence/db";

export async function exceptions(orgId: string) {
  return db.reconciliation.findMany({
    where: { orgId, matchStatus: { in: ["SHORT", "OVER", "DELIVERED_UNREMITTED"] } },
    include: { order: { select: { externalId: true } } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
}
