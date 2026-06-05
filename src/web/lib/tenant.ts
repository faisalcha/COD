import { readSession } from "./auth";

/** Resolve the current tenant (org) from the session. Throws if unauthenticated. */
export async function requireOrg() {
  const session = await readSession();
  if (!session) throw new Error("UNAUTHENTICATED");
  return { orgId: session.orgId, userId: session.userId, role: session.role };
}
