import { ShopifyConnectionStore, ShopifyAdminApi } from "../ports/ShopifyPorts";

/**
 * Called after our system books a courier and gets a CN. Writes a fulfillment
 * (with tracking) back to Shopify so the merchant + buyer see it natively.
 * Triggered from the existing outbox (type: "shopify_fulfillment") so it
 * inherits at-least-once delivery + dedup.
 */
export class PushFulfillmentToShopify {
  constructor(private connections: ShopifyConnectionStore, private admin: ShopifyAdminApi) {}

  async execute(orgId: string, input: { shopifyOrderId: string; trackingNumber: string; trackingUrl?: string; courier: string }) {
    const conn = await this.connections.findByOrg(orgId);
    if (!conn) return { ok: false, reason: "SHOP_NOT_CONNECTED" };
    return this.admin.createFulfillment(conn, input);
  }
}
