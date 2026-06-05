import { Money } from "../shared/Money";
import { OrderLifecycle, OrderStatus } from "./OrderStatus";

export interface OrderProps {
  id: string;
  orgId: string;
  cn: string | null;
  status: OrderStatus;
  paymentType: "COD" | "PREPAID";
  codAmount: Money;
  phone: string;
  customerName: string;
}

/** Rich entity: the transition decision lives here, not in a service. */
export class Order {
  constructor(private props: OrderProps) {}

  get id() { return this.props.id; }
  get orgId() { return this.props.orgId; }
  get status() { return this.props.status; }
  get phone() { return this.props.phone; }
  get customerName() { return this.props.customerName; }
  get codAmount() { return this.props.codAmount; }
  get isCod() { return this.props.paymentType === "COD"; }

  /**
   * Decide the outcome of an incoming courier status without mutating the DB.
   * Returns what *should* happen — the application layer performs the effects.
   */
  applyCourierStatus(next: OrderStatus): {
    changed: boolean;
    notify: boolean;
    isRto: boolean;
    startsReconciliation: boolean;
  } {
    const regression = OrderLifecycle.isRegression(this.props.status, next);
    if (!regression) this.props.status = next;
    return {
      changed: !regression,
      notify: !regression && ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"].includes(next),
      isRto: OrderLifecycle.isRtoEvent(next),
      startsReconciliation: next === "DELIVERED" && this.isCod,
    };
  }

  snapshot(): OrderProps { return { ...this.props }; }
}
