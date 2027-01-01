import type {
  ApiErrorShape,
  Incident,
  IncidentPage,
  IngestionBatch,
  LogPage,
  Service,
  UserProfile,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

let refreshPromise: Promise<boolean> | null = null;

function getCsrfToken(): string | null {
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("sentinel_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
  let payload: ApiErrorShape | undefined;
  try {
    payload = (await response.json()) as ApiErrorShape;
  } catch {
    // The backend normally supplies a standardized error payload.
  }
  throw new ApiError(
    response.status,
    payload?.error.code ?? "HTTP_ERROR",
    payload?.error.message ?? "The request could not be completed.",
    payload?.error.details ?? {},
  );
}

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          credentials: "include",
          headers: { "X-CSRF-Token": getCsrfToken() ?? "" },
        });
        return response.ok;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { refresh?: boolean; idempotencyKey?: string } = {},
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (method !== "GET" && method !== "HEAD") {
    const csrf = getCsrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);

  const response = await fetch(path, { ...init, method, headers, credentials: "include" });
  if (response.status === 401 && options.refresh !== false) {
    const refreshed = await refreshSession();
    if (!refreshed) throw await apiErrorFromResponse(response);
    const retriedHeaders = new Headers(init.headers);
    retriedHeaders.set("X-CSRF-Token", getCsrfToken() ?? "");
    if (options.idempotencyKey) retriedHeaders.set("Idempotency-Key", options.idempotencyKey);
    const retried = await fetch(path, {
      ...init,
      method,
      headers: retriedHeaders,
      credentials: "include",
    });
    return parseResponse<T>(retried);
  }
  return parseResponse<T>(response);
}

async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  try {
    const payload = (await response.json()) as ApiErrorShape;
    return new ApiError(response.status, payload.error.code, payload.error.message, payload.error.details);
  } catch {
    return new ApiError(response.status, "UNAUTHORIZED", "Your session has expired.");
  }
}

export function createIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export interface SentinelDataClient {
  me(): Promise<UserProfile>;
  login(email: string, password: string): Promise<{ user: UserProfile }>;
  logout(): Promise<void>;
  services(): Promise<Service[]>;
  incidents(params?: Record<string, string>): Promise<IncidentPage>;
  incident(id: string): Promise<Incident>;
  createIncident(payload: Record<string, unknown>, key: string): Promise<Incident>;
  updateIncident(id: string, payload: Record<string, unknown>): Promise<Incident>;
  annotateIncident(id: string, text: string, key: string): Promise<unknown>;
  logs(params?: Record<string, string>): Promise<LogPage>;
  importLogs(form: FormData, key: string): Promise<{ batch_id: string; status: string; accepted: number; rejected: number; duplicates: number }>;
  ingestion(id: string): Promise<IngestionBatch>;
  createService(payload: Record<string, unknown>): Promise<Service>;
  updateService(id: string, payload: Record<string, unknown>): Promise<Service>;
}

export const localApi: SentinelDataClient = {
  me: () => apiRequest<UserProfile>("/api/v1/auth/me"),
  login: (email, password) =>
    apiRequest("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }, { refresh: false }),
  logout: () => apiRequest("/api/v1/auth/logout", { method: "POST" }),
  services: () => apiRequest("/api/v1/services"),
  incidents: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiRequest(`/api/v1/incidents${query ? `?${query}` : ""}`);
  },
  incident: (id) => apiRequest(`/api/v1/incidents/${encodeURIComponent(id)}`),
  createIncident: (payload, key) =>
    apiRequest("/api/v1/incidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, { idempotencyKey: key }),
  updateIncident: (id, payload) =>
    apiRequest(`/api/v1/incidents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  annotateIncident: (id, text, key) =>
    apiRequest(`/api/v1/incidents/${encodeURIComponent(id)}/annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }, { idempotencyKey: key }),
  logs: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiRequest(`/api/v1/logs${query ? `?${query}` : ""}`);
  },
  importLogs: (form, key) =>
    apiRequest("/api/v1/logs/import", { method: "POST", body: form }, { idempotencyKey: key }),
  ingestion: (id) => apiRequest(`/api/v1/ingestions/${encodeURIComponent(id)}`),
  createService: (payload) =>
    apiRequest("/api/v1/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  updateService: (id, payload) =>
    apiRequest(`/api/v1/services/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
