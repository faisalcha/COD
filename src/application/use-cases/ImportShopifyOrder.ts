import { ShopifyConnectionStore, OrderIntakePort } from "../ports/ShopifyPorts";
import { mapShopifyOrder } from "./mapShopifyOrder";

/**
 * orders/create | orders/updated handler. Resolves the org from the shop
 * domain, maps the payload, and upserts onto the existing order spine.
 * Idempotent: upsert keyed on (orgId, externalId).
 */
export class ImportShopifyOrder {
  constructor(private connections: ShopifyConnectionStore, private intake: OrderIntakePort) {}

  async execute(shopDomain: string, orderPayload: any) {
    const conn = await this.connections.findByShop(shopDomain);
    if (!conn) return { ok: false, reason: "SHOP_NOT_CONNECTED" };

    const mapped = mapShopifyOrder(conn.orgId, orderPayload);
    if (!mapped) return { ok: true, skipped: "not-shippable" };

    const { orderId, created } = await this.intake.upsertConfirmedOrder(mapped);
    return { ok: true, orderId, created };
  }
}
