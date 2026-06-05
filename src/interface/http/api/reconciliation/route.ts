import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { container } from "@/composition/container";
import { readSession } from "@/web/lib/auth";

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "file too large" }, { status: 413 });

  const fingerprint = createHash("sha256").update(session.orgId).update(text).digest("hex");
  const lines = text.trim().split("\n").filter(Boolean).map((row) => {
    const [cn, amt, date] = row.split(",").map((s) => s.trim());
    return { cn, amountRupees: Number(amt), date: date || undefined };
  });
  const result = await container.importRemittance.execute(session.orgId, fingerprint, lines);
  return NextResponse.json(result);
}
