import { createHash } from "crypto";
import { InboxRepository } from "../ports/OrderRepository";
import { QueuePort } from "../ports/QueuePort";

/**
 * Durable ingest use case. Depends on abstract Inbox + Queue ports — knows
 * nothing about Prisma or BullMQ. Returns after the durable insert; enqueue
 * is best-effort (reaper is the safety net).
 */
export class IngestWebhook {
  constructor(private inbox: InboxRepository, private queue: QueuePort) {}

  async execute(orgId: string, courier: string, rawBody: unknown) {
    const raw = typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody);
    const hash = createHash("sha256").update(orgId).update(courier).update(raw).digest("hex");

    const inboxId = await this.inbox.insertIfNew(orgId, courier, hash, rawBody);
    if (inboxId === null) return { ok: true, duplicate: true };

    this.queue.enqueueStatusJob(inboxId).catch(() => { /* reaper recovers */ });
    return { ok: true, inboxId };
  }
}
