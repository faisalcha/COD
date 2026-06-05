import { CourierGateway } from "@/application/ports/CourierGateway";
import { OrderStatus } from "@/domain/order/OrderStatus";

interface Def {
  statusMap: Record<string, OrderStatus>;
  parsePush(body: any): { cn: string; rawStatus: string } | null;
}

const REGISTRY: Record<string, Def> = {
  POSTEX: {
    statusMap: { "Order Created":"BOOKED","Picked":"PICKED_UP","In Transit to Hub":"IN_TRANSIT",
      "Out For Delivery":"OUT_FOR_DELIVERY","Delivered":"DELIVERED","Attempted":"FAILED_ATTEMPT",
      "Returned":"RTO_INITIATED","Return Received":"RTO_RECEIVED" },
    parsePush: (b) => {
      const cn = b?.trackingNumber ?? b?.cn; const rawStatus = b?.transactionStatus ?? b?.status;
      return cn && rawStatus ? { cn: String(cn), rawStatus } : null;
    },
  },
  LEOPARDS: {
    statusMap: { "Booked":"BOOKED","Pickup Done":"PICKED_UP","In Transit":"IN_TRANSIT",
      "Out For Delivery":"OUT_FOR_DELIVERY","Delivered":"DELIVERED","Delivery Attempted":"FAILED_ATTEMPT",
      "Return To Shipper":"RTO_INITIATED","Returned":"RTO_RECEIVED" },
    parsePush: (b) => {
      const cn = b?.track_number ?? b?.cn; const rawStatus = b?.booked_packet_status ?? b?.status;
      return cn && rawStatus ? { cn: String(cn), rawStatus } : null;
    },
  },
};

export class CourierRegistryGateway implements CourierGateway {
  parsePush(courier: string, body: unknown) {
    return REGISTRY[courier]?.parsePush(body) ?? null;
  }
  normalizeStatus(courier: string, rawStatus: string) {
    return REGISTRY[courier]?.statusMap[rawStatus] ?? null;
  }
}
