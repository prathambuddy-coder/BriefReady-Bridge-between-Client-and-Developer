import type {
  AccountRole,
  AnalysisHistoryEntry,
  AuthResponse,
  BriefAnalysisResponse,
  DeleteHistoryResponse,
  DocumentExtractResponse,
  ExportBriefRequest,
  HelpBriefContext,
  HelpResponse,
  RegisterResponse,
  UserHistoryResponse,
  UserPublic,
  WorkspaceState,
} from "../types/api";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const TOKEN_STORAGE_KEY = "briefready_auth_token";

export class AuthExpiredError extends Error {
  constructor(message = "Session expired. Please sign in again.") {
    super(message);
    this.name = "AuthExpiredError";
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage failures
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data?.detail[0]?.msg) return data.detail[0].msg;
  } catch {
    // ignore json parse failure
  }
  return `Request failed with status ${res.status}`;
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function registerAccount(payload: {
  full_name: string;
  email: string;
  password: string;
  role: AccountRole;
}): Promise<RegisterResponse> {
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchCurrentUser(): Promise<UserPublic> {
  const res = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: authHeaders(),
  });
  if (res.status === 401) {
    clearAuthToken();
    throw new AuthExpiredError(await parseError(res));
  }
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function logoutAccount(): Promise<void> {
  const token = getAuthToken();
  try {
    if (token) {
      await fetch(`${BASE_URL}/api/auth/logout`, {
        method: "POST",
        headers: authHeaders(),
      });
    }
  } finally {
    clearAuthToken();
  }
}

function authOnlyHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function handleAuthFailure(res: Response): Promise<never> {
  if (res.status === 401) {
    clearAuthToken();
    throw new AuthExpiredError(await parseError(res));
  }
  throw new Error(await parseError(res));
}

export async function updateUserProfile(payload: {
  full_name: string;
  role: AccountRole;
}): Promise<UserPublic> {
  const res = await fetch(`${BASE_URL}/api/auth/me`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function extractDocumentText(file: File): Promise<DocumentExtractResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${BASE_URL}/api/extract-document`, {
    method: "POST",
    headers: authOnlyHeaders(),
    body: formData,
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function analyzeRequest(requestText: string): Promise<BriefAnalysisResponse> {
  const res = await fetch(`${BASE_URL}/api/analyze`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ request_text: requestText }),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function askHelp(
  question: string,
  currentView?: string,
  briefContext?: HelpBriefContext
): Promise<HelpResponse> {
  const res = await fetch(`${BASE_URL}/api/help`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      question,
      current_view: currentView,
      brief_context: briefContext ?? null,
    }),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function fetchUserHistory(): Promise<UserHistoryResponse> {
  const res = await fetch(`${BASE_URL}/api/history`, {
    headers: authHeaders(),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function saveBriefWorkspace(
  entryId: number,
  workspaceState: WorkspaceState
): Promise<AnalysisHistoryEntry> {
  const res = await fetch(`${BASE_URL}/api/history/${entryId}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({
      project_title: workspaceState.project_title,
      workspace_state: workspaceState,
    }),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function downloadBriefExport(
  format: "pdf" | "docx",
  payload: ExportBriefRequest
): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/export/${format}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) await handleAuthFailure(res);
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(disposition);
  const fallbackSlug =
    payload.project_title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "briefready-brief";
  const filename = match?.[1] || `${fallbackSlug}.${format}`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return filename;
}

export async function deleteHistoryEntry(entryId: number): Promise<DeleteHistoryResponse> {
  const res = await fetch(`${BASE_URL}/api/history/${entryId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}

export async function clearUserHistory(): Promise<DeleteHistoryResponse> {
  const res = await fetch(`${BASE_URL}/api/history`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) await handleAuthFailure(res);
  return res.json();
}
