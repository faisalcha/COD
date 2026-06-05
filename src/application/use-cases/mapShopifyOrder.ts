import { InboundOrder } from "../ports/ShopifyPorts";

function toPaisa(amount: string | number | null | undefined): bigint {
  const n = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  return Number.isFinite(n) && n >= 0 ? BigInt(Math.round(n * 100)) : 0n;
}

// Pakistani numbers arrive as 03xx..., +923xx..., 0092..., or with spaces/dashes.
export function normalizePkPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  let d = String(raw).replace(/[^\d+]/g, "");
  if (d.startsWith("+92")) return d;
  if (d.startsWith("0092")) return "+92" + d.slice(4);
  if (d.startsWith("92")) return "+" + d;
  if (d.startsWith("0")) return "+92" + d.slice(1);
  if (d.length === 10 && d.startsWith("3")) return "+92" + d; // bare 3xxxxxxxxx
  return d;
}

// COD detection: Shopify in PK has no Shopify Payments, so COD shows up as a
// manual/offline gateway. Treat unpaid + cash-ish gateway as COD.
function isCod(order: any): boolean {
  const gateways: string[] = order.payment_gateway_names ?? [];
  const g = gateways.join(" ").toLowerCase();
  const financial = String(order.financial_status ?? "").toLowerCase();
  const looksCash = /cash on delivery|cod|manual|offline|bank deposit/.test(g);
  if (looksCash) return true;
  // Unpaid/pending with no online gateway => treat as COD (collect on delivery).
  if ((financial === "pending" || financial === "" ) && !/(stripe|paypal|checkout|card)/.test(g)) return true;
  return false;
}

/**
 * Pure mapper. `order` is the Shopify Order webhook/API payload.
 * Returns null if the order isn't shippable yet (e.g. cancelled).
 */
export function mapShopifyOrder(orgId: string, order: any): InboundOrder | null {
  if (order.cancelled_at) return null;

  const ship = order.shipping_address ?? order.billing_address ?? {};
  const cod = isCod(order);
  const totalPaisa = toPaisa(order.total_price ?? order.current_total_price);

  return {
    orgId,
    channel: "shopify",
    externalId: String(order.id),
    customerName:
      [ship.first_name, ship.last_name].filter(Boolean).join(" ").trim() ||
      order.customer?.first_name ||
      "Customer",
    phone: normalizePkPhone(ship.phone ?? order.phone ?? order.customer?.phone),
    address: [ship.address1, ship.address2].filter(Boolean).join(", ").trim(),
    city: ship.city ?? "",
    orderValuePaisa: totalPaisa,
    // For COD the amount to collect is the order total; prepaid collects nothing.
    codAmountPaisa: cod ? totalPaisa : 0n,
    paymentType: cod ? "COD" : "PREPAID",
    shopifyOrderGid: order.admin_graphql_api_id ?? `gid://shopify/Order/${order.id}`,
  };
}
