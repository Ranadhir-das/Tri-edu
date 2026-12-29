import createClient from "openapi-fetch";
import type { paths } from "./schema";

export type { paths };

export function createEdTechApiClient(baseUrl: string, options?: { credentials?: RequestCredentials }) {
  return createClient<paths>({
    baseUrl,
    credentials: options?.credentials ?? "include",
  });
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    status: number;
    request_id: string;
    field_errors?: Record<string, string[]>;
  };
}
