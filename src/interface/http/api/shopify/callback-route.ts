import { NextRequest, NextResponse } from "next/server";
import { shopify } from "@/composition/shopify";

export async function GET(req: NextRequest) {
  const q = Object.fromEntries(req.nextUrl.searchParams.entries());
  const { shop, code, state } = q;

  // SECURITY: verify Shopify's OAuth HMAC and our signed state before trusting anything.
  if (!shopify.verifier.verifyOAuthHmac(q)) return NextResponse.json({ error: "bad hmac" }, { status: 401 });
  const parsed = shopify.verifyState(state);
  if (!parsed || parsed.shop !== shop) return NextResponse.json({ error: "bad state" }, { status: 401 });

  await shopify.connectStore.execute(parsed.orgId, shop, code);
  return NextResponse.redirect(`${process.env.APP_URL}/settings?shopify=connected`);
}
