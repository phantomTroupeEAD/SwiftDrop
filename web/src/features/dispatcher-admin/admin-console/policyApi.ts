import { ApiError } from '../api';

export interface CompanyPolicyDocument {
  content: string;
  etag: string;
  size_bytes: number;
  line_count: number;
  section_count: number;
  updated_at: string;
}

const API_BASE = '/api/v1/ai/admin/policies';

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
  detail?: string;
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  let code = 'HTTP_ERROR';
  let message = fallback;
  try {
    const body = (await response.json()) as ErrorEnvelope;
    if (body?.error?.code) code = body.error.code;
    if (body?.error?.message) message = body.error.message;
    else if (typeof body?.detail === 'string') message = body.detail;
  } catch {
    // Non-JSON error body
  }
  return new ApiError(response.status, code, message);
}

export async function getCompanyPolicy(token: string | null): Promise<CompanyPolicyDocument> {
  if (!token) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sign in as an administrator to view company policies.');
  }

  let response: Response;
  try {
    response = await fetch(API_BASE, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the AI Assistant service. Check that it is running.');
  }

  if (!response.ok) {
    throw await parseError(response, "Couldn't load the company policy document.");
  }

  return (await response.json()) as CompanyPolicyDocument;
}

export async function updateCompanyPolicy(
  token: string | null,
  content: string,
  etag?: string,
): Promise<CompanyPolicyDocument> {
  if (!token) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sign in as an administrator to update company policies.');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (etag) {
    headers['If-Match'] = etag;
  }

  let response: Response;
  try {
    response = await fetch(API_BASE, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ content, etag }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the AI Assistant service. Your changes were not saved.');
  }

  if (!response.ok) {
    throw await parseError(response, "Couldn't save the company policy document.");
  }

  return (await response.json()) as CompanyPolicyDocument;
}
