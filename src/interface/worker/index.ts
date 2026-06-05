import { Worker, Queue } from "bullmq";
import IORedis from "ioredis";
import { container } from "@/composition/container";
import { db } from "@/infrastructure/persistence/db";

const connection = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", { maxRetriesPerRequest: null });

// 1) Status processor — drains the durable inbox (idempotent, monotonic).
new Worker("status", async (job) => container.processStatusEvent.execute(job.data.inboxId),
  { connection, concurrency: Number(process.env.STATUS_CONCURRENCY ?? 20) });

// 2) Outbox dispatcher — WhatsApp + Shopify fulfillment write-back.
new Worker("outbox", async (job) => {
  const row = await db.outbox.findUnique({ where: { id: job.data.outboxId } });
  if (!row || row.status === "DONE") return;
  if (row.type === "whatsapp") {
    const p = row.payload as any;
    const { sendWhatsApp } = await import("@/infrastructure/notification/notify");
    await sendWhatsApp(p.phone, p.template, p.vars);
  } else if (row.type === "shopify_fulfillment") {
    const p = row.payload as any;
    await container.pushFulfillment.execute(p.orgId, p);
  }
  await db.outbox.update({ where: { id: row.id }, data: { status: "DONE" } });
}, { connection, concurrency: 10 });

// 3) Reaper — re-enqueue orphaned inbox/outbox rows.
const statusQueue = new Queue("status", { connection });
const outboxQueue = new Queue("outbox", { connection });
new Worker("reaper", async () => {
  const cutoff = new Date(Date.now() - 60_000);
  const orphans = await db.webhookInbox.findMany({ where: { status: "PENDING", createdAt: { lt: cutoff } }, select: { id: true }, take: 500 });
  for (const o of orphans) await statusQueue.add("status", { inboxId: o.id }, { jobId: o.id });
  const fx = await db.outbox.findMany({ where: { status: "PENDING", createdAt: { lt: cutoff } }, select: { id: true }, take: 500 });
  for (const f of fx) await outboxQueue.add("fx", { outboxId: f.id }, { jobId: f.id });
  return { inbox: orphans.length, outbox: fx.length };
}, { connection });

(async () => {
  const reaperQ = new Queue("reaper", { connection });
  await reaperQ.add("sweep", {}, { repeat: { pattern: "* * * * *" }, jobId: "reaper" });
  console.log("Workers up: status, outbox, reaper.");
})();
