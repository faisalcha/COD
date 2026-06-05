import type { PrismaClient } from "@prisma/client";
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { ShopifyConnectionStore, ShopifyConnection } from "@/application/ports/ShopifyPorts";

// Access tokens are secrets — encrypt at rest (AES-256-GCM). Key from env.
function key() { return Buffer.from(process.env.SHOPIFY_TOKEN_KEY || "0".repeat(64), "hex"); }
function enc(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv.toString("hex"), c.getAuthTag().toString("hex"), ct.toString("hex")].join(":");
}
function dec(blob: string): string {
  const [iv, tag, ct] = blob.split(":");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "hex"));
  d.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([d.update(Buffer.from(ct, "hex")), d.final()]).toString("utf8");
}

export class PrismaShopifyConnectionStore implements ShopifyConnectionStore {
  constructor(private prisma: PrismaClient) {}

  async save(conn: ShopifyConnection) {
    await this.prisma.shopifyConnection.upsert({
      where: { shopDomain: conn.shopDomain },
      create: { orgId: conn.orgId, shopDomain: conn.shopDomain, accessToken: enc(conn.accessToken), scopes: conn.scopes },
      update: { orgId: conn.orgId, accessToken: enc(conn.accessToken), scopes: conn.scopes },
    });
  }
  async findByShop(shopDomain: string) { return this.hydrate(await this.prisma.shopifyConnection.findUnique({ where: { shopDomain } })); }
  async findByOrg(orgId: string) { return this.hydrate(await this.prisma.shopifyConnection.findFirst({ where: { orgId } })); }
  async delete(shopDomain: string) { await this.prisma.shopifyConnection.deleteMany({ where: { shopDomain } }); }

  private hydrate(row: any): ShopifyConnection | null {
    if (!row) return null;
    return { orgId: row.orgId, shopDomain: row.shopDomain, accessToken: dec(row.accessToken), scopes: row.scopes };
  }
}
