/**
 * Composition root — the ONLY place that imports concrete infrastructure and
 * wires it into use cases via their ports. Everything else depends on
 * interfaces. Swap a technology here, nowhere else.
 */
import { PrismaClient } from "@prisma/client";
import IORedis from "ioredis";
import { Queue } from "bullmq";

import { db } from "@/infrastructure/persistence/db";
import { PrismaUnitOfWork } from "@/infrastructure/persistence/PrismaUnitOfWork";
import { PrismaMiscRepositories } from "@/infrastructure/persistence/PrismaMiscRepositories";
import { PrismaRemittanceRepo } from "@/infrastructure/persistence/PrismaRemittanceRepo";
import { PrismaReconRepo } from "@/infrastructure/persistence/PrismaReconRepo";
import { CourierRegistryGateway } from "@/infrastructure/courier/CourierRegistryGateway";
import { RedisCacheAdapter } from "@/infrastructure/cache/RedisCacheAdapter";
import { BullQueueAdapter } from "@/infrastructure/queue/BullQueueAdapter";

import { IngestWebhook } from "@/application/use-cases/IngestWebhook";
import { ProcessStatusEvent } from "@/application/use-cases/ProcessStatusEvent";
import { ImportRemittance } from "@/application/use-cases/ImportRemittance";
import { AssessOrderRisk } from "@/application/use-cases/AssessOrderRisk";
import { HandleConfirmationReply } from "@/application/use-cases/HandleConfirmationReply";
import { PrismaRiskSignalProvider } from "@/infrastructure/persistence/PrismaRiskSignalProvider";
import { PrismaRiskAssessmentStore } from "@/infrastructure/persistence/PrismaRiskAssessmentStore";

const g = globalThis as any;
const prisma: PrismaClient = g.__prisma ?? (g.__prisma = db);
const redis: IORedis = g.__redis ?? (g.__redis = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", { maxRetriesPerRequest: null }));
const statusQueue: Queue = g.__statusQ ?? (g.__statusQ = new Queue("status", { connection: redis }));

const courier = new CourierRegistryGateway();
const cache = new RedisCacheAdapter(redis);
const queue = new BullQueueAdapter(statusQueue);
const uow = new PrismaUnitOfWork(prisma);
const inboxRepo = new PrismaMiscRepositories(prisma as any);
const remittanceRepo = new PrismaRemittanceRepo(prisma);
const reconRepo = new PrismaReconRepo(prisma);
const clock = { now: () => new Date() };
const riskSignals = new PrismaRiskSignalProvider(prisma);
const riskStore = new PrismaRiskAssessmentStore(prisma);

export const container = {
  ingestWebhook: new IngestWebhook(inboxRepo, queue),
  processStatusEvent: new ProcessStatusEvent(uow, courier, cache),
  importRemittance: new ImportRemittance(remittanceRepo, reconRepo, cache, clock),
  assessOrderRisk: new AssessOrderRisk(riskSignals, riskStore, inboxRepo),
  handleConfirmationReply: new HandleConfirmationReply(riskStore),
  async resolveOrgByWebhookId(webhookId: string): Promise<string | null> {
    const org = await prisma.org.findUnique({ where: { webhookId }, select: { id: true } });
    return org?.id ?? null;
  },
  // Shopify sub-container (fulfillment write-back used by the worker)
  get pushFulfillment() { return shopify.pushFulfillment; },
  prisma, redis,
};

// Shopify composition (kept cohesive with its own wiring + signed state)
import { ShopifyHmacVerifier } from "@/infrastructure/shopify/ShopifyHmacVerifier";
import { ShopifyAdminClient } from "@/infrastructure/shopify/ShopifyAdminClient";
import { HttpShopifyOAuthClient } from "@/infrastructure/shopify/ShopifyOAuthClient";
import { PrismaShopifyConnectionStore } from "@/infrastructure/shopify/PrismaShopifyConnectionStore";
import { PrismaOrderIntake } from "@/infrastructure/shopify/PrismaOrderIntake";
import { ImportShopifyOrder } from "@/application/use-cases/ImportShopifyOrder";
import { ConnectShopifyStore } from "@/application/use-cases/ConnectShopifyStore";
import { PushFulfillmentToShopify } from "@/application/use-cases/PushFulfillmentToShopify";
import { createHmac } from "crypto";

const secret = process.env.SHOPIFY_API_SECRET || "dev-secret";
const verifier = new ShopifyHmacVerifier(secret);
const connections = new PrismaShopifyConnectionStore(prisma);
const admin = new ShopifyAdminClient();
const oauth = new HttpShopifyOAuthClient(process.env.SHOPIFY_API_KEY || "", secret, process.env.APP_URL || "");
const intake = new PrismaOrderIntake(prisma);

export function signState(p: { orgId: string; shop: string }): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
function verifyState(state: string): { orgId: string; shop: string } | null {
  const [body, sig] = (state || "").split(".");
  if (!body || !sig || createHmac("sha256", secret).update(body).digest("base64url") !== sig) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
}

export const shopify = {
  verifier, connections, verifyState,
  importOrder: new ImportShopifyOrder(connections, intake),
  connectStore: new ConnectShopifyStore(oauth, connections),
  pushFulfillment: new PushFulfillmentToShopify(connections, admin),
};
