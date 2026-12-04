/** Browser-side fetch helper: JSON in, JSON out, throws Error(message) on API errors. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
    headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiRequestError(data?.error?.message ?? `Request failed (${res.status})`, res.status, data?.error?.code, data?.error);
  }
  return data as T;
}

/** Message for any thrown value, preferring the short wallet/viem message. */
export function errorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { shortMessage?: string; message?: string };
    return e.shortMessage ?? e.message ?? "Something went wrong";
  }
  return String(err);
}
