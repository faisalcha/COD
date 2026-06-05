import { NextRequest, NextResponse } from "next/server";
import { container } from "@/composition/container";
import { rateLimit } from "@/infrastructure/cache/ratelimit";

const MAX_BODY = 64 * 1024;
async function readBody(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return undefined;
  const ct = req.headers.get("content-type") || "";
  try {
    if (ct.includes("urlencoded")) return Object.fromEntries(new URLSearchParams(raw));
    return JSON.parse(raw);
  } catch { try { return Object.fromEntries(new URLSearchParams(raw)); } catch { return undefined; } }
}

export async function POST(req: NextRequest, { params }: { params: { clientId: string; courier: string } }) {
  const courier = params.courier.toUpperCase();
  const rl = await rateLimit(`wh:${params.clientId}`, 600, 10_000);
  if (!rl.allowed) return NextResponse.json({ error: "rate limited" }, { status: 429 });

  const orgId = await container.resolveOrgByWebhookId(params.clientId);
  if (!orgId) return NextResponse.json({ error: "unknown client" }, { status: 404 });

  const body = await readBody(req);
  if (body === undefined) return NextResponse.json({ error: "bad payload" }, { status: 400 });

  const result = await container.ingestWebhook.execute(orgId, courier, body);
  return NextResponse.json(result);
}
