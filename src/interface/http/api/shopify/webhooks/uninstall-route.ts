import { NextRequest, NextResponse } from "next/server";
import { shopify } from "@/composition/shopify";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const hmac = req.headers.get("x-shopify-hmac-sha256") || "";
  const shop = req.headers.get("x-shopify-shop-domain") || "";
  if (!shopify.verifier.verifyWebhookHmac(rawBody, hmac)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await shopify.connections.delete(shop);
  return NextResponse.json({ ok: true });
}
