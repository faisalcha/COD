import { NextResponse } from "next/server";
import { readSession } from "./auth";

export type AuthCtx = { orgId: string; userId: string; role: string };

/**
 * Wrap an authenticated route handler. Centralises:
 *  - 401 on missing session (previously a thrown Error surfaced as 500)
 *  - consistent error -> JSON shaping (no leaked stack traces)
 * Happy-path behaviour is unchanged.
 */
export function withAuth(handler: (ctx: AuthCtx) => Promise<NextResponse>) {
  return async (): Promise<NextResponse> => {
    const session = await readSession();
    if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    try {
      return await handler({ orgId: session.orgId, userId: session.userId, role: session.role });
    } catch (err) {
      const message = err instanceof Error ? err.message : "internal error";
      console.error("[api]", message);
      return NextResponse.json({ error: message }, { status: 400 });
    }
  };
}
