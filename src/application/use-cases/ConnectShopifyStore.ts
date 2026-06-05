import { ShopifyConnectionStore, ShopifyConnection } from "../ports/ShopifyPorts";

export interface ShopifyOAuthClient {
  exchangeCodeForToken(shop: string, code: string): Promise<{ accessToken: string; scopes: string }>;
  registerWebhooks(conn: ShopifyConnection, topics: string[]): Promise<void>;
}

const REQUIRED_WEBHOOKS = ["orders/create", "orders/updated", "app/uninstalled"];

/**
 * Completes OAuth: exchange code -> token, persist the connection, register
 * the webhooks we rely on. orgId is resolved from the signed app-install state.
 */
export class ConnectShopifyStore {
  constructor(private oauth: ShopifyOAuthClient, private store: ShopifyConnectionStore) {}

  async execute(orgId: string, shop: string, code: string) {
    const { accessToken, scopes } = await this.oauth.exchangeCodeForToken(shop, code);
    const conn: ShopifyConnection = { orgId, shopDomain: shop, accessToken, scopes };
    await this.store.save(conn);
    await this.oauth.registerWebhooks(conn, REQUIRED_WEBHOOKS);
    return { ok: true, shop };
  }
}
