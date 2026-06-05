import { NextRequest, NextResponse } from "next/server";
import { buildInstallUrl } from "@/infrastructure/shopify/ShopifyOAuthClient";
import { signState, requireOrgFromSession } from "@/composition/shopify";

const SCOPES = "read_orders,write_fulfillments,read_fulfillments,read_assigned_fulfillment_orders,write_assigned_fulfillment_orders";

export async function GET(req: NextRequest) {
  const shop = req.nextUrl.searchParams.get("shop");
  if (!shop || !/^[a-z0-9-]+\.myshopify\.com$/.test(shop)) {
    return NextResponse.json({ error: "invalid shop" }, { status: 400 });
  }
  const orgId = await requireOrgFromSession();           // seller must be logged in
  const state = signState({ orgId, shop });              // signed, prevents CSRF
  return NextResponse.redirect(buildInstallUrl(shop, process.env.SHOPIFY_API_KEY!, SCOPES, process.env.APP_URL!, state));
}
