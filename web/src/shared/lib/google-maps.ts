import { portalRequest } from '@/features/customer-merchant/portal/api';

export type LatLng = {
  latitude: number;
  longitude: number;
};

export function hasCoordinates(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function validPair(latStr: string, lngStr: string): LatLng | null {
  const latitude = Number(latStr);
  const longitude = Number(lngStr);
  if (!hasCoordinates(latitude, longitude)) return null;
  return { latitude, longitude };
}

/**
 * Extracts coordinates from full Google Maps URLs client-side without network calls.
 * Supports `@lat,lng`, `!3d<lat>!4d<lng>`, `q=lat,lng`, `query=lat,lng`, and `ll=lat,lng`.
 */
export function parseGoogleMapsUrl(rawUrl: string): LatLng | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  // !3d<lat>!4d<lng> (place pin coordinates take precedence over viewport @lat,lng)
  const dataPinMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (dataPinMatch) {
    const pair = validPair(dataPinMatch[1], dataPinMatch[2]);
    if (pair) return pair;
  }

  // Query parameters: q=lat,lng, query=lat,lng, ll=lat,lng
  for (const param of ['q', 'query', 'll']) {
    const val = parsed.searchParams.get(param);
    if (val) {
      const m = val.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (m) {
        const pair = validPair(m[1], m[2]);
        if (pair) return pair;
      }
    }
  }

  // @lat,lng in path
  const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const pair = validPair(atMatch[1], atMatch[2]);
    if (pair) return pair;
  }

  return null;
}

export function isShortGoogleMapsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'maps.app.goo.gl') return true;
    if (host === 'goo.gl' && parsed.pathname.startsWith('/maps')) return true;
    return false;
  } catch {
    return false;
  }
}

export async function resolveGoogleMapsLink(
  rawUrl: string,
  token: string | null,
  signal?: AbortSignal,
): Promise<LatLng> {
  const trimmed = rawUrl.trim();
  const clientParsed = parseGoogleMapsUrl(trimmed);
  if (clientParsed) {
    return clientParsed;
  }

  if (isShortGoogleMapsUrl(trimmed)) {
    const resolved = await portalRequest<{ latitude: number; longitude: number }>(
      '/locations/resolve-map-link',
      {
        method: 'POST',
        token,
        body: { url: trimmed },
        signal,
      },
    );
    if (!hasCoordinates(resolved?.latitude, resolved?.longitude)) {
      throw new Error('Could not extract coordinates from the Google Maps link.');
    }
    return { latitude: resolved.latitude, longitude: resolved.longitude };
  }

  throw new Error('Paste a Google Maps link with coordinates or a maps.app.goo.gl short link.');
}

export async function fetchNearestPostalCode(
  lat: number,
  lng: number,
  token: string | null,
  signal?: AbortSignal,
): Promise<{ postal_code: string; town_name: string } | null> {
  if (!token || !hasCoordinates(lat, lng)) return null;
  try {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    const res = await portalRequest<{ postal_code: string; town_name: string }>(
      `/locations/nearest-postal-code?${params.toString()}`,
      { token, signal },
    );
    if (res?.postal_code && /^\d{5}$/.test(res.postal_code)) {
      return res;
    }
    return null;
  } catch {
    return null;
  }
}

export function googleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function googleMapsQueryUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
