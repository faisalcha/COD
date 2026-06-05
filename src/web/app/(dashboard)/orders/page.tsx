import Link from "next/link";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/tenant";
import { Card } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { NewOrderForm } from "@/components/NewOrderForm";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const { orgId } = await requireOrg();
  const orders = await db.order.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, take: 100 });

  return (
    <div className="rise">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold">Orders</h1>
          <p className="text-sm text-muted">{orders.length} most recent</p>
        </div>
      </div>
      <div className="mb-5"><NewOrderForm /></div>
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Ref</th><th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">City</th><th className="px-4 py-3">COD</th>
              <th className="px-4 py-3">Courier</th><th className="px-4 py-3">CN</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-b border-line/60 hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link href={`/orders/${o.id}`} className="font-mono text-accent">{o.externalId}</Link>
                </td>
                <td className="px-4 py-3">{o.customerName}</td>
                <td className="px-4 py-3 text-muted">{o.city}</td>
                <td className="num px-4 py-3">{Number(o.codAmount).toLocaleString("en-PK")}</td>
                <td className="px-4 py-3 text-muted">{o.courier ?? "—"}</td>
                <td className="num px-4 py-3 text-muted">{o.cn ?? "—"}</td>
                <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">No orders yet. Create one above.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
