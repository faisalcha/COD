"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/http";
import { Button } from "./ui";

export function BookButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  async function book() {
    setLoading(true); setErr("");
    const res = await apiPost(`/api/orders/${orderId}/book`);
    setLoading(false);
    if (res.ok) router.refresh(); else setErr(res.error);
  }
  return (
    <div className="flex items-center gap-3">
      <Button onClick={book} disabled={loading}>{loading ? "Booking…" : "Book with courier"}</Button>
      {err && <span className="text-sm text-danger">{err}</span>}
    </div>
  );
}
