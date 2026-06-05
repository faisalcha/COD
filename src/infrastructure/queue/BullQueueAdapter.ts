import { Queue } from "bullmq";
import { QueuePort } from "@/application/ports/QueuePort";

export class BullQueueAdapter implements QueuePort {
  constructor(private queue: Queue) {}
  async enqueueStatusJob(inboxId: string) {
    await this.queue.add("status", { inboxId },
      { jobId: inboxId, attempts: 8, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000 });
  }
}
