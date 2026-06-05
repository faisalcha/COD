export type OrderStatus =
  | "NEW" | "BOOKED" | "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY"
  | "FAILED_ATTEMPT" | "RTO_INITIATED" | "DELIVERED" | "RTO_RECEIVED";

const RANK: Record<OrderStatus, number> = {
  NEW: 0, BOOKED: 1, PICKED_UP: 2, IN_TRANSIT: 3, OUT_FOR_DELIVERY: 4,
  FAILED_ATTEMPT: 4, RTO_INITIATED: 5, DELIVERED: 6, RTO_RECEIVED: 6,
};
const TERMINAL = new Set<OrderStatus>(["DELIVERED", "RTO_RECEIVED"]);

/** Pure lifecycle rules. Encodes the monotonic state machine as domain logic. */
export const OrderLifecycle = {
  isTerminal(s: OrderStatus): boolean { return TERMINAL.has(s); },

  /** A transition is a regression if current is terminal or the next ranks lower. */
  isRegression(current: OrderStatus, next: OrderStatus): boolean {
    return TERMINAL.has(current) || RANK[next] < RANK[current];
  },

  isDelivered(s: OrderStatus): boolean { return s === "DELIVERED"; },
  isRtoEvent(s: OrderStatus): boolean { return s === "RTO_INITIATED" || s === "FAILED_ATTEMPT"; },
};
