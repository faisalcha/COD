import { requireOrg } from "@/lib/tenant";
import { exceptions } from "@/services/reconciliation";
import { Card } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { ReconcileForm } from "@/components/ReconcileForm";

export const dynamic = "force-dynamic";

export default async function ReconciliationPage() {
  const { orgId } = await requireOrg();
  const exc = await exceptions(orgId);

  return (
    <div className="rise">
      <h1 className="mb-1 font-display text-3xl font-extrabold">Reconciliation</h1>
      <p className="mb-6 text-sm text-muted">Match courier payouts to delivered COD orders — and surface what leaked.</p>

      <div className="mb-6"><ReconcileForm /></div>

      <h2 className="mb-3 font-display text-lg font-bold">Exceptions ({exc.length})</h2>
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">CN</th><th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Expected</th><th className="px-4 py-3">Remitted</th>
              <th className="px-4 py-3">Variance</th><th className="px-4 py-3">Flag</th>
            </tr>
          </thead>
          <tbody>
            {exc.map((r) => (
              <tr key={r.id} className="border-b border-line/60">
                <td className="num px-4 py-3">{r.cn}</td>
                <td className="px-4 py-3">{r.order.externalId}</td>
                <td className="num px-4 py-3">{Number(r.codExpected).toLocaleString("en-PK")}</td>
                <td className="num px-4 py-3">{Number(r.amountRemitted).toLocaleString("en-PK")}</td>
                <td className="num px-4 py-3 text-danger">{Number(r.variance).toLocaleString("en-PK")}</td>
                <td className="px-4 py-3"><StatusBadge status={r.matchStatus} /></td>
              </tr>
            ))}
            {exc.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">No exceptions. Every delivered COD parcel is accounted for. 🎯</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
