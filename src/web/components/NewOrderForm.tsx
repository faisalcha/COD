"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/http";
import { Button, Field } from "./ui";

export function NewOrderForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setLoading(true); setErr("");
    const raw = Object.fromEntries(new FormData(e.currentTarget).entries()) as any;
    const payload = { ...raw, orderValue: Number(raw.orderValue), codAmount: Number(raw.codAmount) };
    const res = await apiPost("/api/orders", payload);
    setLoading(false);
    if (!res.ok) return setErr(res.error);
    setOpen(false); router.refresh();
  }

  if (!open) return <Button onClick={() => setOpen(true)}>+ New order</Button>;
  return (
    <form onSubmit={submit} className="grid w-full grid-cols-2 gap-3 rounded-xl border border-line bg-panel2 p-5">
      <Field label="Order ref" name="externalId" required />
      <Field label="Customer" name="customerName" required />
      <Field label="Phone (E.164)" name="phone" placeholder="+9230..." required />
      <Field label="City" name="city" required />
      <div className="col-span-2"><Field label="Address" name="address" required /></div>
      <Field label="Order value" name="orderValue" type="number" step="0.01" defaultValue="0" required />
      <Field label="COD amount" name="codAmount" type="number" step="0.01" defaultValue="0" required />
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted">Courier</span>
        <select name="courier" className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm">
          <option value="POSTEX">PostEx</option><option value="LEOPARDS">Leopards</option>
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted">Payment</span>
        <select name="paymentType" className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm">
          <option value="COD">COD</option><option value="PREPAID">Prepaid</option>
        </select>
      </label>
      {err && <p className="col-span-2 text-sm text-danger">{err}</p>}
      <div className="col-span-2 mt-1 flex gap-2">
        <Button type="submit" disabled={loading}>{loading ? "…" : "Create order"}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
