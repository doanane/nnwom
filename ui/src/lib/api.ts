/** Calls to the laptop. Every call carries the PIN. */

export class ApiError extends Error {
  /** 0 when the laptop could not be reached at all. */
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function remoteApi(pin: string) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`/api/remote/${path}`, {
        method,
        headers: { "Content-Type": "application/json", "X-Pin": pin },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new ApiError("Cannot reach the laptop. Check the Wi-Fi.", 0);
    }
    if (response.ok) return response.json() as Promise<T>;
    const detail = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new ApiError(detail.detail ?? "Something went wrong.", response.status);
  }

  return {
    get: <T,>(path: string) => call<T>("GET", path),
    post: <T,>(path: string, body?: unknown) => call<T>("POST", path, body),
  };
}

export type RemoteApi = ReturnType<typeof remoteApi>;
