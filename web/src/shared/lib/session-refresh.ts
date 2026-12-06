import type { LoginResponseData } from '@/shared/types/auth';

/**
 * Single-flight session refresh.
 *
 * The refresh token rotates on every call (ADR-003) and a reused token revokes the whole session
 * family. Every caller (app start-up and the API client's 401 recovery) must therefore share one
 * in-flight request, and tabs must take turns via Web Locks, or parallel refreshes can sign the
 * user out.
 *
 * Resolves to the new session, or null when there is nothing to restore (204) or the refresh failed.
 */
let inFlight: Promise<LoginResponseData | null> | undefined;

async function requestRefresh(): Promise<LoginResponseData | null> {
  const response = await fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 204 || !response.ok) return null;
  const result: { data?: LoginResponseData } = await response.json();
  return result.data?.access_token && result.data.user ? result.data : null;
}

export function refreshSessionOnce(): Promise<LoginResponseData | null> {
  inFlight ??= (async () =>
    navigator.locks
      ? await navigator.locks.request('swiftdrop-session-refresh', requestRefresh)
      : requestRefresh())()
    .catch(() => null)
    .finally(() => {
      inFlight = undefined;
    });
  return inFlight;
}

/** Resolves once any refresh that is currently running has finished. */
export function waitForRefresh(): Promise<unknown> {
  return inFlight ?? Promise.resolve();
}
