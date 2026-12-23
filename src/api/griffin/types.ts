export type GriffinMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type GriffinChatRequest = {
  messages: GriffinMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
};

export type GriffinChatResponse = {
  request_id: string;
  provider: 'griffin';
  result: {
    choices?: Array<{
      index?: number;
      message?: GriffinMessage;
      finish_reason?: string | null;
    }>;
    [key: string]: unknown;
  };
};

export type GriffinStatus = {
  enabled: boolean;
  connected: boolean;
  health: Record<string, unknown>;
  readiness: Record<string, unknown>;
  version: Record<string, unknown>;
};
