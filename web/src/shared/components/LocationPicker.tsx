import { useEffect, useRef, useState } from 'react';
import { Link2, Loader2, MapPin, Search, X } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { hasCoordinates, resolveGoogleMapsLink } from '@/shared/lib/google-maps';

type GoogleLatLng = { lat(): number; lng(): number };
type GoogleAddressComponent = { long_name: string; short_name: string; types: string[] };
type GooglePlace = {
  address_components?: GoogleAddressComponent[];
  formatted_address?: string;
  geometry?: { location?: GoogleLatLng };
  name?: string;
};
type GoogleGeocodeResult = {
  address_components?: GoogleAddressComponent[];
  formatted_address?: string;
};
type GoogleMapInstance = {
  setCenter(pos: { lat: number; lng: number }): void;
  setZoom(zoom: number): void;
  addListener(event: string, handler: (e: { latLng?: GoogleLatLng }) => void): { remove(): void };
};
type GoogleMarkerInstance = {
  setPosition(pos: { lat: number; lng: number }): void;
  setMap(map: GoogleMapInstance | null): void;
  addListener(event: string, handler: () => void): { remove(): void };
  getPosition(): GoogleLatLng | null | undefined;
};
type GoogleAutocompleteInstance = {
  addListener(event: string, handler: () => void): { remove(): void };
  getPlace(): GooglePlace;
};

type GoogleMapsNamespace = {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance;
    Marker: new (opts: Record<string, unknown>) => GoogleMarkerInstance;
    Geocoder: new () => {
      geocode(
        req: { location: { lat: number; lng: number } },
        cb: (results: GoogleGeocodeResult[] | null, status: string) => void,
      ): void;
    };
    places: {
      Autocomplete: new (
        input: HTMLInputElement,
        opts: Record<string, unknown>,
      ) => GoogleAutocompleteInstance;
    };
  };
};

function getGoogleMaps(): GoogleMapsNamespace | undefined {
  return (window as unknown as { google?: GoogleMapsNamespace }).google;
}

const DEFAULT_CENTER = { lat: 6.9271, lng: 79.8612 };
let mapsLoadPromise: Promise<GoogleMapsNamespace> | null = null;

function loadGoogleMaps(apiKey: string): Promise<GoogleMapsNamespace> {
  const existing = getGoogleMaps();
  if (existing?.maps?.places) {
    return Promise.resolve(existing);
  }
  if (mapsLoadPromise) return mapsLoadPromise;

  mapsLoadPromise = new Promise((resolve, reject) => {
    const scriptId = 'swiftdrop-google-maps-js';
    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => {
        const g = getGoogleMaps();
        if (g?.maps?.places) resolve(g);
        else reject(new Error('Google Maps Places library failed to initialize.'));
      });
      existingScript.addEventListener('error', () => {
        mapsLoadPromise = null;
        reject(new Error('Failed to load Google Maps.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const g = getGoogleMaps();
      if (g?.maps?.places) resolve(g);
      else {
        mapsLoadPromise = null;
        reject(new Error('Google Maps Places library failed to initialize.'));
      }
    };
    script.onerror = () => {
      mapsLoadPromise = null;
      reject(new Error('Could not load Google Maps. Check your network or API key.'));
    };
    document.head.appendChild(script);
  });

  return mapsLoadPromise;
}

function extractAddressParts(
  components: GoogleAddressComponent[] | undefined,
  fallbackName?: string,
  formattedAddress?: string,
): { address_line1: string; city: string; postal_code: string } {
  const get = (...types: string[]) =>
    components?.find(c => types.some(t => c.types.includes(t)))?.long_name ?? '';

  const streetNumber = get('street_number');
  const route = get('route');
  const sublocality = get('sublocality_level_1', 'sublocality');
  const street = [streetNumber, route].filter(Boolean).join(' ').trim();
  const address_line1 =
    street ||
    sublocality ||
    fallbackName ||
    formattedAddress?.split(',')[0]?.trim() ||
    '';

  const city =
    get('locality') ||
    get('administrative_area_level_2') ||
    get('administrative_area_level_1') ||
    '';

  const rawPostal = get('postal_code').trim();
  const postal_code = /^\d{5}$/.test(rawPostal) ? rawPostal : '';

  return { address_line1, city, postal_code };
}

export type LocationPickerValue = {
  address_line1: string;
  city: string;
  postal_code: string;
  latitude?: number;
  longitude?: number;
};

export type LocationPickerProps = {
  label: string;
  value: LocationPickerValue;
  token: string | null;
  disabled?: boolean;
  testIdPrefix?: string;
  onChange: (patch: Partial<LocationPickerValue>) => void;
};

export function LocationPicker({
  label,
  value,
  token,
  disabled,
  testIdPrefix = 'location',
  onChange,
}: LocationPickerProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
  const [expanded, setExpanded] = useState(false);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<GoogleMarkerInstance | null>(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const hasPin = hasCoordinates(value.latitude, value.longitude);

  useEffect(() => {
    if (!apiKey || !expanded) return;
    let cancelled = false;
    setMapsError('');
    void loadGoogleMaps(apiKey)
      .then(() => {
        if (!cancelled) setMapsReady(true);
      })
      .catch(cause => {
        if (!cancelled) {
          setMapsError(cause instanceof Error ? cause.message : 'Google Maps unavailable.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiKey, expanded]);

  useEffect(() => {
    if (!expanded || !mapsReady) return;
    const g = getGoogleMaps();
    if (!g || !mapContainerRef.current) return;

    const initialCenter = hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude)
      ? { lat: latestValueRef.current.latitude!, lng: latestValueRef.current.longitude! }
      : DEFAULT_CENTER;

    const map = new g.maps.Map(mapContainerRef.current, {
      center: initialCenter,
      zoom: hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude) ? 16 : 12,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });
    mapRef.current = map;

    const marker = new g.maps.Marker({
      map: hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude) ? map : null,
      position: initialCenter,
      draggable: !disabled,
    });
    markerRef.current = marker;

    const geocoder = new g.maps.Geocoder();

    const applyEmptyFieldsFromGeocode = (lat: number, lng: number) => {
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        if (status !== 'OK' || !results?.length) return;
        const parts = extractAddressParts(
          results[0].address_components,
          undefined,
          results[0].formatted_address,
        );
        const current = latestValueRef.current;
        const patch: Partial<LocationPickerValue> = {};
        if (!current.address_line1.trim() && parts.address_line1) {
          patch.address_line1 = parts.address_line1;
        }
        if (!current.city.trim() && parts.city) {
          patch.city = parts.city;
        }
        if (!current.postal_code.trim() && parts.postal_code) {
          patch.postal_code = parts.postal_code;
        }
        if (Object.keys(patch).length > 0) {
          onChangeRef.current(patch);
        }
      });
    };

    const setPinFromInteraction = (lat: number, lng: number) => {
      marker.setPosition({ lat, lng });
      marker.setMap(map);
      onChangeRef.current({ latitude: lat, longitude: lng });
      applyEmptyFieldsFromGeocode(lat, lng);
    };

    const dragListener = marker.addListener('dragend', () => {
      const pos = marker.getPosition();
      if (!pos) return;
      setPinFromInteraction(pos.lat(), pos.lng());
    });

    const clickListener = map.addListener('click', e => {
      if (disabled || !e.latLng) return;
      setPinFromInteraction(e.latLng.lat(), e.latLng.lng());
    });

    let autocompleteListener: { remove(): void } | undefined;
    if (searchInputRef.current) {
      const autocomplete = new g.maps.places.Autocomplete(searchInputRef.current, {
        componentRestrictions: { country: 'lk' },
        fields: ['address_components', 'geometry', 'name', 'formatted_address'],
      });
      autocompleteListener = autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        const loc = place.geometry?.location;
        const parts = extractAddressParts(
          place.address_components,
          place.name,
          place.formatted_address,
        );
        const patch: Partial<LocationPickerValue> = {};
        if (parts.address_line1) patch.address_line1 = parts.address_line1;
        if (parts.city) patch.city = parts.city;
        if (parts.postal_code) patch.postal_code = parts.postal_code;
        if (loc) {
          const lat = loc.lat();
          const lng = loc.lng();
          patch.latitude = lat;
          patch.longitude = lng;
          map.setCenter({ lat, lng });
          map.setZoom(16);
          marker.setPosition({ lat, lng });
          marker.setMap(map);
        }
        onChangeRef.current(patch);
      });
    }

    return () => {
      dragListener.remove();
      clickListener.remove();
      autocompleteListener?.remove();
      marker.setMap(null);
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [expanded, mapsReady, disabled]);

  if (!apiKey) {
    return null;
  }

  async function handleResolveLink(raw = linkInput) {
    const trimmed = raw.trim();
    if (!trimmed || linkBusy || disabled) return;
    setLinkError('');
    setLinkBusy(true);
    try {
      const coords = await resolveGoogleMapsLink(trimmed, token);
      onChange({ latitude: coords.latitude, longitude: coords.longitude });
      const pos = { lat: coords.latitude, lng: coords.longitude };
      if (mapRef.current && markerRef.current) {
        mapRef.current.setCenter(pos);
        mapRef.current.setZoom(16);
        markerRef.current.setPosition(pos);
        markerRef.current.setMap(mapRef.current);
      }
      const g = getGoogleMaps();
      if (g?.maps?.Geocoder) {
        new g.maps.Geocoder().geocode({ location: pos }, (results, status) => {
          if (status !== 'OK' || !results?.length) return;
          const parts = extractAddressParts(
            results[0].address_components,
            undefined,
            results[0].formatted_address,
          );
          const current = latestValueRef.current;
          const patch: Partial<LocationPickerValue> = {};
          if (!current.address_line1.trim() && parts.address_line1) {
            patch.address_line1 = parts.address_line1;
          }
          if (!current.city.trim() && parts.city) {
            patch.city = parts.city;
          }
          if (!current.postal_code.trim() && parts.postal_code) {
            patch.postal_code = parts.postal_code;
          }
          if (Object.keys(patch).length > 0) {
            onChangeRef.current(patch);
          }
        });
      }
    } catch (cause) {
      setLinkError(cause instanceof Error ? cause.message : 'Could not resolve Google Maps link.');
    } finally {
      setLinkBusy(false);
    }
  }

  return (
    <div
      className="mt-3 rounded-sm border border-border bg-surface p-3 space-y-2.5"
      data-testid={`${testIdPrefix}-picker`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="text-xs font-semibold text-text">
            {label} map pin <span className="font-normal text-text-muted">(optional)</span>
          </span>
          {hasPin && (
            <Badge
              variant="success"
              className="font-mono text-xs tabular-nums"
              data-testid={`${testIdPrefix}-coords-badge`}
            >
              {value.latitude!.toFixed(5)}, {value.longitude!.toFixed(5)}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {hasPin && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              aria-label={`Clear ${label.toLowerCase()} pin`}
              className="h-7 px-2 text-xs"
              onClick={() => {
                onChange({ latitude: undefined, longitude: undefined });
                markerRef.current?.setMap(null);
              }}
              data-testid={`${testIdPrefix}-clear-pin-btn`}
            >
              <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Clear pin
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            className="h-7 px-2.5 text-xs"
            onClick={() => setExpanded(prev => !prev)}
            aria-expanded={expanded}
            data-testid={`${testIdPrefix}-toggle-map-btn`}
          >
            {expanded ? 'Hide map' : hasPin ? 'Adjust pin' : 'Pin on map'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-2.5 pt-1">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-muted"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              type="text"
              disabled={disabled || !mapsReady}
              aria-label={`${label} place search`}
              placeholder="Search place or street in Sri Lanka…"
              className="pl-8 text-xs"
              data-testid={`${testIdPrefix}-places-input`}
              onKeyDown={e => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2
                className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-muted"
                aria-hidden="true"
              />
              <Input
                type="url"
                value={linkInput}
                disabled={disabled || linkBusy}
                aria-label={`${label} Google Maps link`}
                placeholder="Paste Google Maps link (optional)"
                className="pl-8 text-xs"
                data-testid={`${testIdPrefix}-map-link-input`}
                onChange={e => {
                  setLinkInput(e.target.value);
                  setLinkError('');
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleResolveLink();
                  }
                }}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || linkBusy || !linkInput.trim()}
              onClick={() => void handleResolveLink()}
              data-testid={`${testIdPrefix}-resolve-link-btn`}
            >
              {linkBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : 'Resolve'}
            </Button>
          </div>

          {linkError && (
            <p role="alert" className="text-xs text-status-error-ink">
              {linkError}
            </p>
          )}

          {mapsError ? (
            <p role="alert" className="rounded-sm border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-ink">
              {mapsError}
            </p>
          ) : (
            <div
              ref={mapContainerRef}
              className="h-48 w-full overflow-hidden rounded-sm border border-border bg-surface-subtle"
              aria-label={`${label} location map`}
            />
          )}
          <p className="text-xs text-text-muted">
            Click the map or drag the pin to set exact coordinates. Only empty address fields are auto-filled.
          </p>
        </div>
      )}
    </div>
  );
}
