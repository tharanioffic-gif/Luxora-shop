export const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const API_BASE = `${API_ORIGIN}/api/v1`;

export function mediaUrl(url?: string | null): string {
  if (!url) return "/images/lookbook-coat.webp";
  return url.startsWith("/uploads/") ? `${API_ORIGIN}${url}` : url;
}

const TOKEN_KEY = "luxora_access_token";
const REFRESH_KEY = "luxora_refresh_token";

export const getAccessToken = () => localStorage.getItem(TOKEN_KEY);
export const getRefreshToken = () => localStorage.getItem(REFRESH_KEY);

export function saveTokens(access: string, refresh: string): void {
  localStorage.setItem(TOKEN_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function rawFetch(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new ApiError("We can't reach the store right now. Check your connection and try again.", 0);
  }
}

let refreshing: Promise<boolean> | null = null;

/** A refresh token works once, so parallel requests (and other tabs) must share a single refresh. */
function refreshTokens(staleAccess: string | null): Promise<boolean> {
  const run = async () => {
    if (getAccessToken() && getAccessToken() !== staleAccess) return true; // another tab already did it
    const refresh = getRefreshToken();
    if (!refresh) return false;
    const res = await rawFetch("/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (res.ok) {
      const data = await res.json();
      saveTokens(data.access_token, data.refresh_token);
      return true;
    }
    if (res.status === 401) {
      clearTokens();
      window.dispatchEvent(new Event("luxora:signed-out"));
    }
    return false;
  };
  refreshing ??= (navigator.locks ? navigator.locks.request("luxora-refresh", run) : run()).finally(() => {
    refreshing = null;
  }) as Promise<boolean>;
  return refreshing;
}

async function errorFrom(res: Response): Promise<ApiError> {
  let message = "Something went wrong. Please try again.";
  try {
    const { detail } = await res.json();
    if (typeof detail === "string") message = detail;
    else if (Array.isArray(detail) && detail[0]?.msg) {
      const field = String(detail[0].loc?.at(-1) ?? "").replace(/_/g, " ");
      const text = String(detail[0].msg).replace(/^Value error, /, "");
      message = field && field !== "body" && !text.includes(field) ? `${field[0].toUpperCase()}${field.slice(1)}: ${text}` : text;
    }
  } catch {
    /* not JSON */
  }
  return new ApiError(message, res.status);
}

async function send(path: string, options: RequestInit, retry = true): Promise<Response> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...(options.headers as Record<string, string>),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const res = await rawFetch(path, { ...options, headers });
  if (res.status === 401 && retry && getRefreshToken() && !/^\/auth\/(login|admin|register|refresh)/.test(path)) {
    if (await refreshTokens(token)) return send(path, options, false);
  }
  if (!res.ok) throw await errorFrom(res);
  return res;
}

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  return (await send(path, options)).json() as Promise<T>;
}

export const api = {
  get: <T = any>(path: string) => apiRequest<T>(path),
  post: <T = any>(path: string, body?: unknown) => apiRequest<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: <T = any>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  del: <T = any>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
  upload: <T = any>(path: string, form: FormData) => apiRequest<T>(path, { method: "POST", body: form }),
  blob: async (path: string) => (await send(path, {})).blob(),
};

export async function downloadFile(path: string, filename: string): Promise<void> {
  const url = URL.createObjectURL(await api.blob(path));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Please try again.");
