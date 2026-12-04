/** Thrown for any non-2xx API response. `code` is the stable machine-readable error code. */
export class DualPayError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "DualPayError";
  }
}

export async function toError(res: Response): Promise<DualPayError> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  const error = body?.error;
  return new DualPayError(
    error?.message ?? `Request failed with HTTP ${res.status}`,
    res.status,
    error?.code ?? "http_error",
    (error as Record<string, unknown>) ?? {},
  );
}
