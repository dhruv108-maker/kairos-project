const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
const TOKEN_KEY = "kairos.access_token";
const INSTITUTION_KEY = "kairos.active_institution_id";
let institutionResolutionInFlight: Promise<string | null> | null = null;

export function getActiveInstitutionId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(INSTITUTION_KEY);
}

export function setActiveInstitutionId(institutionId: string): void {
  const normalized = institutionId.trim();
  if (!normalized) throw new Error("Institution ID cannot be blank.");
  window.localStorage.setItem(INSTITUTION_KEY, normalized);
}

export function clearActiveInstitutionId(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(INSTITUTION_KEY);
}

/**
 * Resolve the selected institution against the authenticated account's active
 * memberships. Never select an arbitrary tenant when a user belongs to more
 * than one institution.
 */
export async function ensureActiveInstitutionId(forceRefresh = false): Promise<string | null> {
  if (institutionResolutionInFlight) return institutionResolutionInFlight;
  institutionResolutionInFlight = (async () => {
    const current = forceRefresh ? null : getActiveInstitutionId();
    const response = await apiRequest<{ items: Array<{ id: string; name: string; status: string; roles?: string[] }> }>("/institutions/me");
    const institutions = response.items ?? [];
    const active = institutions.filter((item) => item.status.toUpperCase() === "ACTIVE");
    if (current && active.some((item) => item.id === current)) return current;
    if (active.length === 1) {
      setActiveInstitutionId(active[0].id);
      return active[0].id;
    }
    clearActiveInstitutionId();
    return null;
  })();
  try { return await institutionResolutionInFlight; }
  finally { institutionResolutionInFlight = null; }
}

let refreshInFlight: Promise<AuthResponse | null> | null = null;

export interface KairosAccount {
  id: string;
  email: string;
  full_name: string;
  phone_number: string | null;
  is_active: boolean;
  /** Backward-compatible alias for email verification only. */
  is_verified: boolean;
  email_verified: boolean;
  identity_verified: boolean;
  last_login_at: string | null;
  roles: string[];
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  account: KairosAccount;
}

export interface ApiValidationError {
  loc: Array<string | number>;
  msg: string;
  type?: string;
}

export class ApiError extends Error {
  status: number;
  validationErrors: ApiValidationError[];
  constructor(message: string, status: number, validationErrors: ApiValidationError[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.validationErrors = validationErrors;
  }
}

export function getAccessToken(): string | null {
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(token: string): void {
  window.sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken(): void {
  window.sessionStorage.removeItem(TOKEN_KEY);
}

export async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshInFlight) return refreshInFlight;
  const performRefresh = async (): Promise<AuthResponse | null> => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        clearAccessToken();
        return null;
      }
      const result = await response.json() as AuthResponse;
      setAccessToken(result.access_token);
      return result;
    } catch {
      return null;
    }
  };
  refreshInFlight = (async () => {
    try {
      // Web Locks serializes refresh-cookie rotation across tabs where supported.
      // No token is broadcast between tabs; the browser sends the HttpOnly cookie.
      if (typeof navigator !== "undefined" && navigator.locks) {
        return await navigator.locks.request("kairos-auth-refresh", performRefresh);
      }
      return await performRefresh();
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

const AUTH_BROADCAST = "kairos-auth-session";
function announceLogout(): void {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(AUTH_BROADCAST);
    channel.postMessage({ type: "logout" });
    channel.close();
  }
}

export function subscribeToSessionLogout(onLogout: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(AUTH_BROADCAST);
  channel.onmessage = (event: MessageEvent) => {
    if (event.data?.type === "logout") {
      clearAccessToken();
      onLogout();
    }
  };
  return () => channel.close();
}

function accessTokenExpiresSoon(token: string | null): boolean {
  if (!token) return false;
  try {
    const payload = token.split(".")[1];
    if (!payload) return false;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(window.atob(normalized)) as { exp?: number };
    return typeof claims.exp === "number" && claims.exp * 1000 - Date.now() <= 120_000;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const isSessionEndpoint = /\/auth\/(login|refresh|logout)(?:$|\?)/.test(path);
  const isInstitutionBootstrap = /\/institutions\/me(?:$|\?)/.test(path);
  // Resolve the tenant before any tenant-scoped request, including direct page
  // loads that bypass getRoleDashboard(). The bootstrap endpoint itself is
  // intentionally exempt to prevent recursive resolution.
  if (!isSessionEndpoint && !isInstitutionBootstrap && !getActiveInstitutionId()) {
    await ensureActiveInstitutionId();
  }
  const requiresInstitution = /^\/(?:faculty\/|faculty-management\/|students\/|student\/|institutions\/[^/]+\/|institution\/|analytics\/|blind-assessments\/|assessment-rubrics(?:\/|$))/.test(path);
  if (requiresInstitution && !getActiveInstitutionId()) {
    const selected = await ensureActiveInstitutionId();
    if (!selected) {
      throw new ApiError(
        "No active institution is selected. Choose an institution you belong to, then retry.",
        400,
      );
    }
  }
  if (!isSessionEndpoint && accessTokenExpiresSoon(getAccessToken())) {
    await refreshSession();
  }
  const headers = new Headers(init.headers);
  const institutionId = getActiveInstitutionId();
  if (institutionId && !headers.has("X-Institution-ID") && !isSessionEndpoint) {
    headers.set("X-Institution-ID", institutionId);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = getAccessToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const requestUrl = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  let response = await fetch(requestUrl, { ...init, headers, credentials: "include" });
  if ((response.status === 400 || response.status === 403) && institutionId && !isInstitutionBootstrap && !isSessionEndpoint) {
    const body = await response.clone().json().catch(() => ({})) as { detail?: unknown };
    const tenantRejected = typeof body.detail === "string" &&
      (body.detail.includes("X-Institution-ID") ||
       body.detail.includes("No active membership in this institution") ||
       body.detail.includes("Institution not found"));
    if (tenantRejected) {
      clearActiveInstitutionId();
      const nextInstitution = await ensureActiveInstitutionId(true);
      if (nextInstitution && nextInstitution !== institutionId) {
        headers.set("X-Institution-ID", nextInstitution);
        response = await fetch(requestUrl, { ...init, headers, credentials: "include" });
      }
    }
  }
  if (response.status === 401 && !isSessionEndpoint) {
    const renewed = await refreshSession();
    if (renewed) {
      headers.set("Authorization", `Bearer ${renewed.access_token}`);
      response = await fetch(requestUrl, { ...init, headers, credentials: "include" });
    } else {
      clearAccessToken();
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !isSessionEndpoint) clearAccessToken();
    let message = `Request failed (${response.status})`;
    let validationErrors: ApiValidationError[] = [];
    try {
      const payload = await response.json() as { detail?: unknown; error?: { message?: string } };
      if (typeof payload.detail === "string") message = payload.detail;
      else if (Array.isArray(payload.detail)) {
        const details = payload.detail as ApiValidationError[];
        validationErrors = details.filter((item) => item && Array.isArray(item.loc) && typeof item.msg === "string");
        message = details.map((item) => {
          const location = Array.isArray(item.loc) ? item.loc.filter((part) => part !== "body").join(". ") : "";
          return location ? `${location}: ${item.msg}` : item.msg;
        }).filter(Boolean).join(". ") || message;
      } else if (payload.error?.message) message = payload.error.message;
    } catch {
      // Keep the status-based message when the response is not JSON.
    }
    throw new ApiError(message, response.status, validationErrors);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function signIn(email: string, password: string): Promise<AuthResponse> {
  const result = await apiRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  setAccessToken(result.access_token);
  return result;
}

export function getCurrentAccount(): Promise<KairosAccount> {
  return apiRequest<KairosAccount>("/auth/me");
}

export function signOut(): void {
  const token = getAccessToken();
  clearAccessToken();
  clearActiveInstitutionId();
  announceLogout();

  // Always clear/revoke the HttpOnly refresh cookie, even if the access token
  // is missing or expired. Local logout is immediate if the network is offline.
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  void fetch(`${API_BASE_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers,
  }).catch(() => {
    // Local logout has already completed; the server cookie expires within seven days.
  });
}

export async function getRoleDashboard(account: KairosAccount): Promise<unknown> {
  const roles = account.roles.map((role) => role.toUpperCase());
  if (roles.includes("STUDENT") || roles.includes("FACULTY")) {
    const institutionId = await ensureActiveInstitutionId();
    if (!institutionId) return null;
    if (roles.includes("FACULTY")) return apiRequest("/faculty/me/dashboard");
    return apiRequest("/students/me/dashboard");
  }

  // The request header and dashboard path use the same verified active membership.
  try {
    const institutionId = await ensureActiveInstitutionId();
    if (!institutionId) return null;
    return await apiRequest(`/institutions/${encodeURIComponent(institutionId)}/dashboard`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return null;
    throw error;
  }
}

export async function downloadApiFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, { headers, credentials: "include" });
  if (!response.ok) {
    if (response.status === 401) clearAccessToken();
    throw new ApiError(`Download failed (${response.status})`, response.status);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
