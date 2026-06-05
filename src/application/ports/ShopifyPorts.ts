/** A Shopify store connected to one of our orgs. */
export interface ShopifyConnection {
  orgId: string;
  shopDomain: string;          // e.g. acme.myshopify.com
  accessToken: string;         // offline token (encrypted at rest in infra)
  scopes: string;
}

/** Persists OAuth installs + maps shop domain <-> org. */
export interface ShopifyConnectionStore {
  save(conn: ShopifyConnection): Promise<void>;
  findByShop(shopDomain: string): Promise<ShopifyConnection | null>;
  findByOrg(orgId: string): Promise<ShopifyConnection | null>;
  delete(shopDomain: string): Promise<void>;
}

/** Outbound calls back to Shopify's Admin API (fulfillment write-back). */
export interface ShopifyAdminApi {
  createFulfillment(
    conn: ShopifyConnection,
    input: { shopifyOrderId: string; trackingNumber: string; trackingUrl?: string; courier: string }
  ): Promise<{ ok: boolean; fulfillmentId?: string }>;
}

/** Verifies Shopify webhook HMAC + OAuth state — security boundary. */
export interface ShopifyVerifier {
  verifyWebhookHmac(rawBody: string, hmacHeader: string): boolean;
  verifyOAuthHmac(query: Record<string, string>): boolean;
}

/** The order shape the rest of the system already understands. */
export interface InboundOrder {
  orgId: string;
  channel: "shopify";
  externalId: string;          // Shopify order id (idempotency key per org)
  customerName: string;
  phone: string;
  address: string;
  city: string;
  orderValuePaisa: bigint;
  codAmountPaisa: bigint;
  paymentType: "COD" | "PREPAID";
  shopifyOrderGid: string;     // for fulfillment write-back
}

/** Drops a confirmed order onto the existing spine (same path as manual/Gap-1). */
export interface OrderIntakePort {
  upsertConfirmedOrder(order: InboundOrder): Promise<{ orderId: string; created: boolean }>;
}
