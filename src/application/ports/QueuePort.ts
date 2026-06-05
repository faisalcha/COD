export interface QueuePort {
  enqueueStatusJob(inboxId: string): Promise<void>;
}
