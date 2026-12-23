import { apiRequest, getAccessToken } from "./kairos-client";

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

export interface GriffinUploadResponse {
  job_id: string;
  status: string;
  project_id?: string;
  report_id?: string;
}
export interface GriffinEvaluationEvent {
  job_id?: string;
  step: string;
  progress: number;
  detail: string;
  [key: string]: unknown;
}
export interface GriffinResultsResponse {
  job_id?: string;
  results: unknown[];
  [key: string]: unknown;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\\/+$/, "");

export const griffinApi = {
  status: () => apiRequest<Record<string, unknown>>("/griffin/status"),
  models: () => apiRequest<Record<string, unknown>>("/griffin/models"),
  chat: (payload: GriffinChatRequest) =>
    apiRequest<GriffinChatResponse>("/griffin/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadReport: async (file: File): Promise<GriffinUploadResponse> => {
    const form = new FormData();
    form.append("file", file, file.name);
    return apiRequest<GriffinUploadResponse>("/griffin/core/reports", {
      method: "POST",
      body: form,
    });
  },
  startEvaluation: (jobId: string) =>
    apiRequest<Record<string, unknown>>(`/griffin/core/evaluate/${encodeURIComponent(jobId)}`, {
      method: "POST",
    }),
  getResults: (jobId: string) =>
    apiRequest<GriffinResultsResponse>(`/griffin/core/results/${encodeURIComponent(jobId)}`),
  listenEvaluationEvents: async (
    jobId: string,
    onEvent: (event: GriffinEvaluationEvent) => void,
    onComplete: () => void,
    onError: (error: Error) => void,
    signal?: AbortSignal,
  ) => {
    try {
      const headers = new Headers({ Accept: "text/event-stream" });
      const token = getAccessToken();
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const response = await fetch(
        `${API_BASE}/griffin/core/evaluate/${encodeURIComponent(jobId)}/events`,
        { headers, credentials: "include", cache: "no-store", signal },
      );
      if (!response.ok) {
        let detail = `Griffin progress request failed (${response.status})`;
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
        const frames = buffer.split(/\\r?\\n\\r?\\n/);
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const data = frame.split(/\\r?\\n/).filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim()).join("\\n");
          if (!data) continue;
          const event = JSON.parse(data) as GriffinEvaluationEvent;
          onEvent(event);
          if (event.step === "error") throw new Error(event.detail || "Griffin evaluation failed");
          if (event.step === "complete" || event.progress >= 100) {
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
