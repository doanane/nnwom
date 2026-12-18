/** Calls to the laptop's own server. */

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const isFile = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !isFile ? { "Content-Type": "application/json" } : {},
      body: isFile ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach Nnwom. Is its black window still open?");
  }
  if (response.status === 204) return null as T;
  const data = (await response.json().catch(() => null)) as { detail?: unknown } | null;
  if (response.ok) return data as T;
  const detail = data?.detail;
  const message = Array.isArray(detail)
    ? detail.map((d: { loc: unknown[]; msg: string }) => `${String(d.loc.at(-1))}: ${d.msg}`).join(". ")
    : (detail as string | undefined);
  throw new ApiError(message || `Something went wrong (${response.status}).`, response.status);
}
