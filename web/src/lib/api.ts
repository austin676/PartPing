// Typed fetch wrapper. Throws ApiFailure with field errors (422) or "server not reachable" (status 0).

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export class ApiFailure extends Error {
  status: number;
  fields: FieldError[];
  constructor(status: number, message: string, fields: FieldError[] = []) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
  get unreachable() {
    return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
  }
  fieldError(name: string): string | undefined {
    return this.fields.find((f) => f.field === name)?.message;
  }
}

/** API origin. Empty in dev and when the server also serves the web app; set VITE_API_BASE at build time
 *  (for example https://partping-api.up.railway.app) when the web app is hosted separately. */
export const API_BASE = String(import.meta.env["VITE_API_BASE"] ?? "").replace(/\/$/, "");

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFailure(0, "Server not reachable. Is `npm run dev` running?");
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    if (!res.ok) throw new ApiFailure(res.status, res.status >= 500 ? "Server not reachable" : `Unexpected response (${res.status})`);
  }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; fields?: FieldError[] };
    throw new ApiFailure(res.status, j.error ?? `Request failed (${res.status})`, j.fields ?? []);
  }
  return json as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
};
