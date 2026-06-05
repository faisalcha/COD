export interface OutboxEffect {
  type: "whatsapp" | "courier_book";
  dedupKey: string;
  payload: unknown;
}
export interface OutboxPort {
  enqueue(effect: OutboxEffect): Promise<void>;
}
