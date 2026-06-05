import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();
async function main() {
  const org = await db.org.create({ data: { name: "Demo Store" } });
  await db.user.create({ data: { orgId: org.id, name: "Demo Owner", email: "demo@store.pk", password: await bcrypt.hash("password123", 10) } });
  await db.courierConfig.createMany({ data: [
    { orgId: org.id, courier: "POSTEX", settlementModel: "ADVANCE" },
    { orgId: org.id, courier: "LEOPARDS", settlementModel: "ON_DELIVERY" },
  ]});
  console.log("Seeded. Login demo@store.pk / password123 · webhookId:", org.webhookId);
}
main().finally(() => db.$disconnect());
