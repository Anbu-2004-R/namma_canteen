/**
 * Standard API error envelope from Blueprint Section 10:
 * { code, message, details }
 */
export interface ApiErrorEnvelope {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface DataClientConfig {
  mode: 'demo-local' | 'rest' | 'supabase';
  baseUrl?: string;
}

export const defaultClientConfig: DataClientConfig = {
  mode: 'demo-local',
};

/** Generates a client-side idempotency key for checkout and wallet writes (FR-40, FR-H16). */
export function createIdempotencyKey(prefix = 'nc'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
