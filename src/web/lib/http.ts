type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Single client-side POST helper. Replaces the duplicated fetch/parse/error
 *  blocks in AuthForm, NewOrderForm, BookButton, ReconcileForm. */
export async function apiPost<T = unknown>(path: string, body?: unknown): Promise<Result<T>> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, data: data as T };
  return { ok: false, error: typeof data?.error === "string" ? data.error : "Request failed" };
}
