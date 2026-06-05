import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/tenant";
import { Card } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";
import { BookButton } from "@/components/BookButton";

export const dynamic = "force-dynamic";

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex justify-between border-b border-line/50 py-2 text-sm">
    <span className="text-muted">{k}</span><span className="text-right">{v}</span>
  </div>
);

export default async function OrderDetail({ params }: { params: { id: string } }) {
  const { orgId } = await requireOrg();
  const order = await db.order.findFirst({
    where: { id: params.id, orgId },
    include: { rtoLogs: true, reconciliation: true },
  });
  if (!order) notFound();

  return (
    <div className="rise max-w-3xl">
      <div className="mb-5 flex items-center gap-3">
        <h1 className="font-display text-3xl font-extrabold">Order {order.externalId}</h1>
        <StatusBadge status={order.status} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card className="p-5">
          <h2 className="mb-3 font-display text-lg font-bold">Customer & delivery</h2>
          <Row k="Customer" v={order.customerName} />
          <Row k="Phone" v={<span className="num">{order.phone}</span>} />
          <Row k="Address" v={order.address} />
          <Row k="City" v={order.city} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-display text-lg font-bold">Shipment & money</h2>
          <Row k="Courier" v={order.courier ?? "—"} />
          <Row k="CN" v={<span className="num">{order.cn ?? "—"}</span>} />
          <Row k="Order value" v={<span className="num">PKR {Number(order.orderValue).toLocaleString("en-PK")}</span>} />
          <Row k="COD" v={<span className="num">PKR {Number(order.codAmount).toLocaleString("en-PK")}</span>} />
          <Row k="Payment" v={order.paymentType} />
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Actions</h2>
        </div>
        {!order.cn ? (
          <BookButton orderId={order.id} />
        ) : (
          <p className="text-sm text-muted">
            Booked. Status updates arrive automatically via the courier webhook.
            {order.awbUrl && <> · <a className="text-accent" href={order.awbUrl}>Airway bill</a></>}
          </p>
        )}
      </Card>

      {order.reconciliation && (
        <Card className="mt-4 p-5">
          <h2 className="mb-3 font-display text-lg font-bold">Reconciliation</h2>
          <Row k="Status" v={<StatusBadge status={order.reconciliation.matchStatus} />} />
          <Row k="Expected" v={<span className="num">PKR {Number(order.reconciliation.codExpected).toLocaleString("en-PK")}</span>} />
          <Row k="Remitted" v={<span className="num">PKR {Number(order.reconciliation.amountRemitted).toLocaleString("en-PK")}</span>} />
          <Row k="Variance" v={<span className="num">PKR {Number(order.reconciliation.variance).toLocaleString("en-PK")}</span>} />
        </Card>
      )}

      {order.rtoLogs.length > 0 && (
        <Card className="mt-4 p-5">
          <h2 className="mb-3 font-display text-lg font-bold">RTO history</h2>
          {order.rtoLogs.map((r) => (
            <Row key={r.id} k={new Date(r.createdAt).toLocaleString()} v={r.reason} />
          ))}
        </Card>
      )}
    </div>
  );
}
