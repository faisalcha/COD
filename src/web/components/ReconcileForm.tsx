"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/http";
import { Button } from "./ui";

export function ReconcileForm() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true); setMsg("");
    const lines = csv.trim().split("\n").filter(Boolean).map((row) => {
      const [cn, amt, date] = row.split(",").map((s) => s.trim());
      return { cn, amountRemitted: Number(amt), remittanceDate: date || undefined };
    });
    const res = await apiPost<{ results: Record<string, number> }>("/api/reconciliation", { lines });
    setLoading(false);
    if (!res.ok) return setMsg(res.error);
    const r = res.data.results;
    setMsg(`Matched ${r.matched} · Short ${r.short} · Over ${r.over} · Unremitted ${r.unremitted} · Unknown ${r.unknown}`);
    router.refresh();
  }

  return (
    <div className="rounded-xl border border-line bg-panel2 p-5">
      <div className="mb-2 text-sm font-medium">Paste courier remittance (CSV: <span className="num">cn,amount[,date]</span>)</div>
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5}
        placeholder={"PE123,2500\nLE456,1800,2026-05-20"}
        className="num w-full rounded-lg border border-line bg-ink p-3 text-sm outline-none focus:border-accent/60" />
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={run} disabled={loading || !csv.trim()}>{loading ? "Reconciling…" : "Run reconciliation"}</Button>
        {msg && <span className="num text-sm text-muted">{msg}</span>}
      </div>
    </div>
  );
}
