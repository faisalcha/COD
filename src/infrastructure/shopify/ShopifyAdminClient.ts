import { ShopifyAdminApi, ShopifyConnection } from "@/application/ports/ShopifyPorts";

const API_VERSION = "2025-01";

const TRACKING_URLS: Record<string, (cn: string) => string> = {
  POSTEX: (cn) => `https://postex.pk/tracking?cn=${cn}`,
  LEOPARDS: (cn) => `https://leopardscourier.com/track?cn=${cn}`,
  TCS: (cn) => `https://www.tcsexpress.com/track/${cn}`,
  TRAX: (cn) => `https://sonic.pk/tracking?cn=${cn}`,
  BLUEEX: (cn) => `https://blue-ex.com/track?cn=${cn}`,
};

export class ShopifyAdminClient implements ShopifyAdminApi {
  private async graphql(conn: ShopifyConnection, query: string, variables: any) {
    const res = await fetch(`https://${conn.shopDomain}/admin/api/${API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": conn.accessToken },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`Shopify Admin API ${res.status}`);
    return res.json();
  }

  async createFulfillment(conn: ShopifyConnection, input: { shopifyOrderId: string; trackingNumber: string; trackingUrl?: string; courier: string }) {
    // 1) find the fulfillment order id for this order
    const foResp = await this.graphql(conn, `
      query($id: ID!) { order(id: $id) { fulfillmentOrders(first: 1) { nodes { id } } } }
    `, { id: `gid://shopify/Order/${input.shopifyOrderId.replace(/\D/g, "")}` });

    const foId = foResp?.data?.order?.fulfillmentOrders?.nodes?.[0]?.id;
    if (!foId) return { ok: false };

    const url = input.trackingUrl ?? TRACKING_URLS[input.courier]?.(input.trackingNumber);

    // 2) create the fulfillment with tracking (notifies the customer)
    const resp = await this.graphql(conn, `
      mutation($f: FulfillmentV2Input!) {
        fulfillmentCreateV2(fulfillment: $f) {
          fulfillment { id status }
          userErrors { field message }
        }
      }
    `, {
      f: {
        lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: foId }],
        trackingInfo: { number: input.trackingNumber, url, company: input.courier },
        notifyCustomer: true,
      },
    });

    const ff = resp?.data?.fulfillmentCreateV2?.fulfillment;
    return { ok: !!ff, fulfillmentId: ff?.id };
  }
}
