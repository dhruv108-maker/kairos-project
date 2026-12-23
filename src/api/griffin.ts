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

// Uses Kairos session auth and never exposes Griffin's server-side API key.
export const griffinApi = {
  status: () => apiRequest<Record<string, unknown>>("/griffin/status"),
  models: () => apiRequest<Record<string, unknown>>("/griffin/models"),
  chat: (payload: GriffinChatRequest) =>
    apiRequest<GriffinChatResponse>("/griffin/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
