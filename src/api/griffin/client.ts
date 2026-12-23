import type { GriffinChatRequest, GriffinChatResponse, GriffinStatus } from './types';

const API_BASE = (import.meta.env.VITE_KAIROS_API_BASE_URL ?? '').replace(/\\/$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.detail ?? `Kairos API request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

// The browser talks only to Kairos. Griffin credentials are never accepted here.
export const griffinApi = {
  status: () => request<GriffinStatus>('/api/v1/griffin/status'),
  chat: (body: GriffinChatRequest) =>
    request<GriffinChatResponse>('/api/v1/griffin/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
