/**
 * Same-origin API client for Web browser panels.
 * Uses HttpOnly cookies + CSRF token header (zero tokens in localStorage).
 */

export interface ApiErrorShape {
  code: string;
  message: string;
  status: number;
  request_id: string;
  field_errors: Record<string, string[]>;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId: string;
  readonly fieldErrors: Record<string, string[]>;

  constructor(err: ApiErrorShape) {
    super(err.message);
    this.name = "ApiClientError";
    this.code = err.code;
    this.status = err.status;
    this.requestId = err.request_id || "";
    this.fieldErrors = err.field_errors || {};
  }
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_count: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationMeta;
  meta: { request_id: string };
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

let cachedCsrfToken: string | null = null;

export function setCsrfTokenHint(token: string | null): void {
  if (token) cachedCsrfToken = token;
}

async function ensureCsrfToken(): Promise<string> {
  const fromCookie = readCookie("csrftoken");
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) return cachedCsrfToken;
  const resp = await fetch("/api/v1/auth/csrf", { credentials: "include" });
  if (resp.ok) {
    const body = (await resp.json()) as { data?: { csrf_token?: string } };
    const tok = body.data?.csrf_token || readCookie("csrftoken") || "";
    cachedCsrfToken = tok;
    return tok;
  }
  return "";
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers || {}),
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (method !== "GET") {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers["X-CSRFToken"] = csrf;
    }
  }

  const resp = await fetch(path, {
    method,
    credentials: "include",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!resp.ok) {
    const errObj = (parsed.error as Partial<ApiErrorShape>) || {};
    throw new ApiClientError({
      code: errObj.code || "api_error",
      message: errObj.message || `Request failed with status ${resp.status}.`,
      status: errObj.status || resp.status,
      request_id: errObj.request_id || "",
      field_errors: errObj.field_errors || {},
    });
  }

  return parsed as T;
}

export async function apiUploadMultipart<T>(path: string, formData: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const csrf = await ensureCsrfToken();
  if (csrf) headers["X-CSRFToken"] = csrf;

  const resp = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers,
    body: formData,
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  if (!resp.ok) {
    const errObj = (parsed.error as Partial<ApiErrorShape>) || {};
    throw new ApiClientError({
      code: errObj.code || "api_error",
      message: errObj.message || `Upload failed with status ${resp.status}.`,
      status: errObj.status || resp.status,
      request_id: errObj.request_id || "",
      field_errors: errObj.field_errors || {},
    });
  }
  return parsed as T;
}
