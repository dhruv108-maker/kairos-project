import { apiRequest } from "./kairos-client";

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
  choices?: Array<{
    index?: number;
    message?: GriffinChatMessage;
    finish_reason?: string | null;
  }>;
  [key: string]: unknown;
}

export type GriffinDocumentType = "curriculum" | "report";

export interface GriffinDocumentParseRequest {
  file_id: string;
  document_type: GriffinDocumentType;
  options?: Record<string, unknown>;
}

export interface GriffinDocumentParseReceipt {
  job_id?: string;
  document_id?: string;
  status?: string;
  [key: string]: unknown;
}

export interface GriffinParseJob {
  job_id?: string;
  document_id?: string;
  status?: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | string;
  [key: string]: unknown;
}

export interface GriffinDocumentEvidence {
  document_id?: string;
  evidence?: unknown[];
  [key: string]: unknown;
}

// All calls use Kairos session auth. Griffin's API key remains server-side.
export const griffinApi = {
  status: () => apiRequest<Record<string, unknown>>("/griffin/status"),
  models: () => apiRequest<Record<string, unknown>>("/griffin/models"),
  chat: (payload: GriffinChatRequest) =>
    apiRequest<GriffinChatResponse>("/griffin/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  parseDocument: (payload: GriffinDocumentParseRequest) =>
    apiRequest<GriffinDocumentParseReceipt>("/griffin/documents/parse", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  parseJob: (jobId: string) =>
    apiRequest<GriffinParseJob>(`/griffin/documents/parse/${encodeURIComponent(jobId)}`),
  documentEvidence: (documentId: string) =>
    apiRequest<GriffinDocumentEvidence>(
      `/griffin/documents/${encodeURIComponent(documentId)}/evidence`,
    ),
};
