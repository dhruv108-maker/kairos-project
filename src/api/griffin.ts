import { apiRequest, getAccessToken, refreshSession } from "./kairos-client";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

export interface GriffinChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
export interface GriffinChatRequest {
  messages: GriffinChatMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
}
export interface GriffinChatResponse {
  id?: string;
  model?: string;
  choices?: Array<{ index?: number; message?: GriffinChatMessage; finish_reason?: string | null }>;
  [key: string]: unknown;
}
export interface GriffinSavedWorkspace {
  id: string;
  workspace_id: string;
  title: string;
  status: string;
  curriculum?: Record<string, unknown> | null;
  reports?: Array<Record<string, unknown>> | null;
  job_id?: string | null;
  results?: GriffinResultsResponse | null;
  placement_id?: string | null;
  linkage_status?: "LINKED" | "UNLINKED" | string;
  created_at?: string | null;
  updated_at?: string | null;
}
export interface GriffinWorkspaceResponse {
  id: string;
  title?: string;
}
export interface GriffinCurriculumResponse {
  id: string;
  workspace_id: string;
  title: string;
  filename: string;
  total_units: number;
  total_topics: number;
  uploaded_at?: string;
}
export interface GriffinReportResponse {
  id: string;
  workspace_id: string;
  filename: string;
  student_name?: string | null;
  uploaded_at?: string;
}
export interface GriffinEvaluationEvent {
  id?: string;
  job_id?: string;
  status?: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | string;
  progress?: number;
  progress_percentage?: number;
  current_step?: string;
  step?: string;
  detail?: string;
  latest_event?: unknown;
  [key: string]: unknown;
}
export interface GriffinEvaluationStatus extends GriffinEvaluationEvent {
  job_id: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | string;
}
export interface GriffinResultsResponse {
  job_id?: string;
  workspace_id?: string;
  status?: string;
  total_results?: number;
  results: Array<{
    id: string | number;
    report_id: string;
    report_name: string;
    student_name?: string | null;
    coverage_pct?: number | null;
    confidence_score?: number | null;
    overall_verdict: string;
    griffin_result: Record<string, unknown> | null;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}
export interface GriffinCurriculumPreview {
  id: string;
  title: string;
  filename: string;
  total_units: number;
  total_topics: number;
  syllabus_tree?: Record<string, unknown>;
  units: Array<{
    id: number;
    unit_number: number;
    unit_title: string;
    description?: string | null;
    topics: Array<{ id: number; code?: string | null; title: string }>;
  }>;
}

async function griffinFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Use Kairos' shared authenticated request pipeline so Griffin requests get
  // the same proactive refresh and 401 retry behaviour as every other API call.
  return apiRequest<T>(path, init);
}

export const griffinApi = {
  status: () => apiRequest<Record<string, unknown>>("/griffin/status"),
  coreStatus: () => griffinFetch<{ available: boolean; engine?: string; database?: string }>("/griffin/core/status"),
  models: () => apiRequest<Record<string, unknown>>("/griffin/models"),
  chat: (payload: GriffinChatRequest) =>
    apiRequest<GriffinChatResponse>("/griffin/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSavedWorkspaces: () => griffinFetch<{ items: GriffinSavedWorkspace[] }>("/griffin/core/workspaces"),
  getSavedWorkspace: (id: string) => griffinFetch<GriffinSavedWorkspace>(`/griffin/core/workspaces/${encodeURIComponent(id)}`),
  listMyPlacements: () => apiRequest<{ items: Array<{ id: string; status: string; start_date?: string | null; end_date?: string | null }> }>("/modules/internships/placements/me"),
  listMyProfileAssessments: () => griffinFetch<{ items: Array<{ id: string; placement_id: string; griffin_job_id: string; overall_score: number | null; feedback: string | null; competency_tags: unknown[]; created_at: string | null }> }>("/griffin/core/profile-assessments/me"),
  createWorkspace: (title: string, placementId?: string) => {
    const form = new FormData();
    form.append("title", title);
    if (placementId) form.append("placement_id", placementId);
    return griffinFetch<GriffinWorkspaceResponse>("/griffin/core/workspaces", { method: "POST", body: form });
  },
  uploadCurriculum: (workspaceId: string, file: File, title: string) => {
    const form = new FormData();
    form.append("workspace_id", workspaceId);
    form.append("title", title);
    form.append("file", file, file.name);
    return griffinFetch<GriffinCurriculumResponse>("/griffin/core/curriculum", { method: "POST", body: form });
  },
  getCurriculumPreview: (curriculumId: string) =>
    griffinFetch<GriffinCurriculumPreview>(`/griffin/core/curriculum/${encodeURIComponent(curriculumId)}/preview`),
  uploadReports: (workspaceId: string, files: File[], studentName?: string) => {
    const form = new FormData();
    form.append("workspace_id", workspaceId);
    if (studentName?.trim()) form.append("student_name", studentName.trim());
    files.forEach((file) => form.append("files", file, file.name));
    return griffinFetch<{ items: GriffinReportResponse[]; count: number }>("/griffin/core/reports", { method: "POST", body: form });
  },
  startEvaluation: (workspaceId: string, reportIds: string[]) => {
    const form = new FormData();
    form.append("workspace_id", workspaceId);
    reportIds.forEach((id) => form.append("report_ids", id));
    return griffinFetch<{ success?: boolean; job_id: string; evaluation?: Record<string, unknown> }>("/griffin/core/evaluations", { method: "POST", body: form });
  },
  getEvaluationStatus: (jobId: string) =>
    griffinFetch<GriffinEvaluationStatus>(`/griffin/core/evaluations/${encodeURIComponent(jobId)}/status`),
  getEvaluationLogs: (jobId: string) =>
    griffinFetch<{ events: Array<Record<string, unknown>>; current_step?: string }>(`/griffin/core/evaluations/${encodeURIComponent(jobId)}/logs`),
  getResults: (jobId: string) =>
    griffinFetch<GriffinResultsResponse>(`/griffin/core/evaluations/${encodeURIComponent(jobId)}/results`),
  listenEvaluationEvents: async (
    jobId: string,
    onEvent: (event: GriffinEvaluationEvent) => void,
    onComplete: () => void,
    onError: (error: Error) => void,
    signal?: AbortSignal,
  ) => {
    try {
      const requestUrl = `${API_BASE}/griffin/core/evaluations/${encodeURIComponent(jobId)}/stream`;
      const headers = new Headers({ Accept: "text/event-stream" });
      let token = getAccessToken();
      if (!token) {
        const renewed = await refreshSession();
        token = renewed?.access_token ?? getAccessToken();
      }
      if (token) headers.set("Authorization", `Bearer ${token}`);
      let response = await fetch(requestUrl, {
        headers, credentials: "include", cache: "no-store", signal,
      });
      // EventSource-style streaming bypasses apiRequest, so it must perform its
      // own refresh-and-retry when the access token has expired or been revoked.
      if (response.status === 401) {
        const renewed = await refreshSession();
        if (renewed?.access_token) {
          headers.set("Authorization", `Bearer ${renewed.access_token}`);
          response = await fetch(requestUrl, {
            headers, credentials: "include", cache: "no-store", signal,
          });
        }
      }
      if (!response.ok) {
        let detail = `Griffin progress stream failed (${response.status})`;
        try {
          const body = await response.json();
          if (typeof body.detail === "string") detail = body.detail;
        } catch { /* retain status message */ }
        throw new Error(detail);
      }
      if (!response.body) throw new Error("Griffin progress stream is unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!signal?.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const data = frame.split(/\r?\n/).filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim()).join("\n");
          if (!data) continue;
          const event = JSON.parse(data) as GriffinEvaluationEvent;
          onEvent(event);
          if (event.status === "FAILED" || event.step === "error") {
            throw new Error(String(event.detail || event.current_step || "Griffin evaluation failed"));
          }
          if (event.status === "COMPLETED" || event.step === "complete" || Number(event.progress_percentage ?? event.progress) >= 100) {
            await reader.cancel().catch(() => undefined);
            onComplete();
            return;
          }
        }
      }
    } catch (error) {
      if (!signal?.aborted) onError(error instanceof Error ? error : new Error(String(error)));
    }
  },
};
