import { Badge } from "./ui";

const TONE: Record<string, string> = {
  NEW: "muted", BOOKED: "info", PICKED_UP: "info", IN_TRANSIT: "info",
  OUT_FOR_DELIVERY: "accent", DELIVERED: "accent",
  FAILED_ATTEMPT: "warn", RTO_INITIATED: "danger", RTO_RECEIVED: "danger",
  PENDING: "muted", MATCHED: "accent", SHORT: "danger", OVER: "warn",
  DELIVERED_UNREMITTED: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={TONE[status] ?? "muted"}>{status.replaceAll("_", " ").toLowerCase()}</Badge>;
}
