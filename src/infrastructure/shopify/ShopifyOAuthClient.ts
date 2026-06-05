import { ShopifyOAuthClient } from "@/application/use-cases/ConnectShopifyStore";
import { ShopifyConnection } from "@/application/ports/ShopifyPorts";

const API_VERSION = "2025-01";

export class HttpShopifyOAuthClient implements ShopifyOAuthClient {
  constructor(private apiKey: string, private apiSecret: string, private appUrl: string) {}

  async exchangeCodeForToken(shop: string, code: string) {
    const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: this.apiKey, client_secret: this.apiSecret, code }),
    });
    if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
    const data = await res.json();
    return { accessToken: data.access_token, scopes: data.scope };
  }

  async registerWebhooks(conn: ShopifyConnection, topics: string[]) {
    for (const topic of topics) {
      await fetch(`https://${conn.shopDomain}/admin/api/${API_VERSION}/webhooks.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": conn.accessToken },
        body: JSON.stringify({
          webhook: {
            topic,
            address: `${this.appUrl}/api/shopify/webhooks/${topic.replace("/", "-")}`,
            format: "json",
          },
        }),
      }).catch((e) => console.error(`[shopify] webhook register ${topic} failed`, e));
    }
  }
}

/** Build the install consent URL. `state` is a signed token carrying orgId. */
export function buildInstallUrl(shop: string, apiKey: string, scopes: string, appUrl: string, state: string) {
  const redirectUri = encodeURIComponent(`${appUrl}/api/shopify/callback`);
  return `https://${shop}/admin/oauth/authorize?client_id=${apiKey}&scope=${encodeURIComponent(scopes)}&redirect_uri=${redirectUri}&state=${state}`;
}
