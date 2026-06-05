import { createHmac, timingSafeEqual } from "crypto";
import { ShopifyVerifier } from "@/application/ports/ShopifyPorts";

export class ShopifyHmacVerifier implements ShopifyVerifier {
  constructor(private apiSecret: string) {}

  // Webhook: HMAC-SHA256 of the RAW body, base64, compared to X-Shopify-Hmac-Sha256.
  verifyWebhookHmac(rawBody: string, hmacHeader: string): boolean {
    if (!hmacHeader) return false;
    const digest = createHmac("sha256", this.apiSecret).update(rawBody, "utf8").digest("base64");
    return safeEqual(digest, hmacHeader);
  }

  // OAuth callback: HMAC of sorted query params (excluding hmac/signature), hex.
  verifyOAuthHmac(query: Record<string, string>): boolean {
    const { hmac, signature, ...rest } = query;
    if (!hmac) return false;
    const message = Object.keys(rest).sort().map((k) => `${k}=${rest[k]}`).join("&");
    const digest = createHmac("sha256", this.apiSecret).update(message).digest("hex");
    return safeEqual(digest, hmac);
  }
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb); // constant-time — avoids HMAC timing attacks
}
