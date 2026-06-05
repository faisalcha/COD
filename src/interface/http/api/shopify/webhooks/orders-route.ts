import { NextRequest, NextResponse } from "next/server";
import { shopify } from "@/composition/shopify";

export async function POST(req: NextRequest) {
  const rawBody = await req.text(); // RAW body required for HMAC
  const hmac = req.headers.get("x-shopify-hmac-sha256") || "";
  const shop = req.headers.get("x-shopify-shop-domain") || "";

  // SECURITY BOUNDARY: reject anything we can't cryptographically attribute to Shopify.
  if (!shopify.verifier.verifyWebhookHmac(rawBody, hmac)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: any;
  try { payload = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }

  // Delegate to the use case; respond 200 quickly (Shopify retries on non-2xx).
  const result = await shopify.importOrder.execute(shop, payload);
  return NextResponse.json(result);
}
