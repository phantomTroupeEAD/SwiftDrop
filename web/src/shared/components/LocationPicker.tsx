import { useEffect, useRef, useState } from 'react';
import { Link2, Loader2, MapPin, Search, X } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { fetchNearestPostalCode, hasCoordinates, resolveGoogleMapsLink } from '@/shared/lib/google-maps';

type GoogleLatLng = { lat(): number; lng(): number };
type GoogleAddressComponent = {
  long_name?: string;
  short_name?: string;
  longText?: string;
  shortText?: string;
  types: string[];
};
type GooglePlace = {
  address_components?: GoogleAddressComponent[];
  formatted_address?: string;
  geometry?: { location?: GoogleLatLng };
  name?: string;
};
type GooglePlaceNew = {
  displayName?: string;
  formattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: GoogleLatLng;
  fetchFields(opts: { fields: string[] }): Promise<void>;
};
type GoogleAutocompleteSuggestionItem = {
  placePrediction?: {
    placeId?: string;
    text?: { toString(): string };
    toPlace(): GooglePlaceNew;
  };
};
type GoogleGeocodeResult = {
  address_components?: GoogleAddressComponent[];
  formatted_address?: string;
  geometry?: { location?: GoogleLatLng };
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
    importLibrary?: (name: string) => Promise<Record<string, unknown>>;
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance;
    Marker: new (opts: Record<string, unknown>) => GoogleMarkerInstance;
    Geocoder: new () => {
      geocode(
        req: { location?: { lat: number; lng: number }; address?: string },
        cb: (results: GoogleGeocodeResult[] | null, status: string) => void,
      ): void;
    };
    places: {
      Autocomplete?: new (
        input: HTMLInputElement,
        opts: Record<string, unknown>,
      ) => GoogleAutocompleteInstance;
      AutocompleteSessionToken?: new () => unknown;
      AutocompleteSuggestion?: {
        fetchAutocompleteSuggestions(req: {
          input: string;
          includedRegionCodes?: string[];
          sessionToken?: unknown;
        }): Promise<{ suggestions: GoogleAutocompleteSuggestionItem[] }>;
      };
    };
  };
};

function getGoogleMaps(): GoogleMapsNamespace | undefined {
  return (window as unknown as { google?: GoogleMapsNamespace }).google;
}

type LoadedGoogleMaps = {
  Map: GoogleMapsNamespace['maps']['Map'];
  Marker: GoogleMapsNamespace['maps']['Marker'];
  Geocoder: GoogleMapsNamespace['maps']['Geocoder'];
  places: GoogleMapsNamespace['maps']['places'];
};

const DEFAULT_CENTER = { lat: 6.9271, lng: 79.8612 };
let mapsLoadPromise: Promise<LoadedGoogleMaps> | null = null;
let loadedMapsCache: LoadedGoogleMaps | null = null;

async function ensureLibraries(g: GoogleMapsNamespace): Promise<LoadedGoogleMaps> {
  if (loadedMapsCache) return loadedMapsCache;

  let MapCtor = g.maps.Map;
  let MarkerCtor = g.maps.Marker;
  let GeocoderCtor = g.maps.Geocoder;
  let placesLib = g.maps.places ?? {};

  if (g.maps.importLibrary) {
    try {
      const [mapsLib, placesImported, geocodingLib] = await Promise.all([
        g.maps.importLibrary('maps'),
        g.maps.importLibrary('places'),
        g.maps.importLibrary('geocoding'),
      ]);
      MapCtor = (mapsLib?.Map as GoogleMapsNamespace['maps']['Map']) ?? MapCtor;
      MarkerCtor = (mapsLib?.Marker as GoogleMapsNamespace['maps']['Marker']) ?? MarkerCtor;
      GeocoderCtor = (geocodingLib?.Geocoder as GoogleMapsNamespace['maps']['Geocoder']) ?? GeocoderCtor;
      placesLib = {
        ...placesLib,
        ...(placesImported as Partial<GoogleMapsNamespace['maps']['places']>),
      };
    } catch {
      // Fall back to synchronous window.google.maps constructors
    }
  }

  if (typeof MapCtor !== 'function') {
    throw new Error('Google Maps failed to initialize Map constructor.');
  }

  loadedMapsCache = {
    Map: MapCtor,
    Marker: MarkerCtor,
    Geocoder: GeocoderCtor,
    places: placesLib,
  };
  return loadedMapsCache;
}

function loadGoogleMaps(apiKey: string): Promise<LoadedGoogleMaps> {
  if (loadedMapsCache) {
    return Promise.resolve(loadedMapsCache);
  }
  const existing = getGoogleMaps();
  if (existing?.maps && typeof existing.maps.Map === 'function') {
    return ensureLibraries(existing);
  }
  if (mapsLoadPromise) return mapsLoadPromise;

  mapsLoadPromise = new Promise((resolve, reject) => {
    const callbackName = '__swiftdropInitGoogleMaps';
    const win = window as unknown as Record<string, unknown>;
    const finishLoad = () => {
      const g = getGoogleMaps();
      if (g?.maps) {
        void ensureLibraries(g).then(resolve, err => {
          mapsLoadPromise = null;
          reject(err instanceof Error ? err : new Error('Google Maps library failed to initialize.'));
        });
      } else {
        mapsLoadPromise = null;
        reject(new Error('Google Maps library failed to initialize.'));
      }
    };

    const scriptId = 'swiftdrop-google-maps-js';
    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript) {
      if (getGoogleMaps()?.maps && typeof getGoogleMaps()?.maps?.Map === 'function') {
        finishLoad();
        return;
      }
      existingScript.addEventListener('load', finishLoad);
      existingScript.addEventListener('error', () => {
        mapsLoadPromise = null;
        reject(new Error('Failed to load Google Maps.'));
      });
      return;
    }

    win[callbackName] = () => {
      delete win[callbackName];
      finishLoad();
    };

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      delete win[callbackName];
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
  const get = (...types: string[]) => {
    const comp = components?.find(c => types.some(t => c.types.includes(t)));
    return comp?.longText ?? comp?.long_name ?? '';
  };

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
  const formattedPostal = formattedAddress?.match(/\b(\d{5})\b/)?.[1] ?? '';
  const postal_code = /^\d{5}$/.test(rawPostal) ? rawPostal : formattedPostal;

  return { address_line1, city, postal_code };
}

function extractPartsFromGeocodeResults(
  results: GoogleGeocodeResult[],
): { address_line1: string; city: string; postal_code: string } {
  let address_line1 = '';
  let city = '';
  let postal_code = '';
  for (const res of results) {
    const parts = extractAddressParts(res.address_components, undefined, res.formatted_address);
    if (!address_line1 && parts.address_line1) address_line1 = parts.address_line1;
    if (!city && parts.city) city = parts.city;
    if (!postal_code && parts.postal_code) postal_code = parts.postal_code;
    if (address_line1 && city && postal_code) break;
  }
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
  alwaysExpanded?: boolean;
  overwriteOnPin?: boolean;
  testIdPrefix?: string;
  onChange: (patch: Partial<LocationPickerValue>) => void;
};

export function LocationPicker({
  label,
  value,
  token,
  disabled,
  alwaysExpanded = false,
  overwriteOnPin = false,
  testIdPrefix = 'location',
  onChange,
}: LocationPickerProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
  const [expanded, setExpanded] = useState(alwaysExpanded);
  const isExpanded = alwaysExpanded || expanded;
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ id: string; label: string; toPlace: () => GooglePlaceNew }>>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<GoogleMarkerInstance | null>(null);
  const sessionTokenRef = useRef<unknown>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const latestValueRef = useRef(value);
  latestValueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const hasPin = hasCoordinates(value.latitude, value.longitude);

  const applyNearestPostalFallback = async (
    lat: number,
    lng: number,
    shouldFillPostal: boolean,
    shouldFillCity: boolean,
  ) => {
    if (!shouldFillPostal && !shouldFillCity) return;
    const nearest = await fetchNearestPostalCode(lat, lng, tokenRef.current);
    if (!nearest) return;
    const patch: Partial<LocationPickerValue> = {};
    if (shouldFillPostal && nearest.postal_code) patch.postal_code = nearest.postal_code;
    if (shouldFillCity && nearest.town_name) patch.city = nearest.town_name;
    if (Object.keys(patch).length > 0) {
      onChangeRef.current(patch);
    }
  };

  useEffect(() => {
    if (!apiKey || !isExpanded) return;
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
  }, [apiKey, isExpanded]);

  useEffect(() => {
    if (!isExpanded || !mapsReady) return;
    const loaded = loadedMapsCache;
    if (!loaded || !mapContainerRef.current) return;

    const initialCenter = hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude)
      ? { lat: latestValueRef.current.latitude!, lng: latestValueRef.current.longitude! }
      : DEFAULT_CENTER;

    const map = new loaded.Map(mapContainerRef.current, {
      center: initialCenter,
      zoom: hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude) ? 16 : 12,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });
    mapRef.current = map;

    const marker = new loaded.Marker({
      map: hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude) ? map : null,
      position: initialCenter,
      draggable: !disabled,
    });
    markerRef.current = marker;

    const geocoder = new loaded.Geocoder();

    const applyFieldsFromGeocode = (lat: number, lng: number) => {
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        const current = latestValueRef.current;
        if (status !== 'OK' || !results?.length) {
          void applyNearestPostalFallback(
            lat,
            lng,
            overwriteOnPin || !current.postal_code.trim(),
            overwriteOnPin || !current.city.trim(),
          );
          return;
        }
        const parts = extractPartsFromGeocodeResults(results);
        const patch: Partial<LocationPickerValue> = {};
        if ((overwriteOnPin || !current.address_line1.trim()) && parts.address_line1) {
          patch.address_line1 = parts.address_line1;
        }
        if ((overwriteOnPin || !current.city.trim()) && parts.city) {
          patch.city = parts.city;
        }
        if ((overwriteOnPin || !current.postal_code.trim()) && parts.postal_code) {
          patch.postal_code = parts.postal_code;
        }
        if (Object.keys(patch).length > 0) {
          onChangeRef.current(patch);
        }
        if (!parts.postal_code || !parts.city) {
          void applyNearestPostalFallback(
            lat,
            lng,
            !parts.postal_code && (overwriteOnPin || !current.postal_code.trim()),
            !parts.city && (overwriteOnPin || !current.city.trim()),
          );
        }
      });
    };

    const setPinFromInteraction = (lat: number, lng: number) => {
      marker.setPosition({ lat, lng });
      marker.setMap(map);
      onChangeRef.current({ latitude: lat, longitude: lng });
      applyFieldsFromGeocode(lat, lng);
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

    if (!hasCoordinates(latestValueRef.current.latitude, latestValueRef.current.longitude)) {
      const typedAddress = [
        latestValueRef.current.address_line1,
        latestValueRef.current.city,
        latestValueRef.current.postal_code,
        'Sri Lanka',
      ]
        .map(s => s.trim())
        .filter(Boolean)
        .join(', ');
      if (typedAddress && typedAddress !== 'Sri Lanka') {
        geocoder.geocode({ address: typedAddress }, (results, status) => {
          const loc = results?.[0]?.geometry?.location;
          if (status !== 'OK' || !loc || !mapRef.current) return;
          const pos = { lat: loc.lat(), lng: loc.lng() };
          mapRef.current.setCenter(pos);
          mapRef.current.setZoom(15);
          marker.setPosition(pos);
          marker.setMap(mapRef.current);
        });
      }
    }

    let autocompleteListener: { remove(): void } | undefined;
    if (searchInputRef.current && !loaded.places.AutocompleteSuggestion && loaded.places.Autocomplete) {
      const autocomplete = new loaded.places.Autocomplete(searchInputRef.current, {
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
  }, [isExpanded, mapsReady, disabled, overwriteOnPin]);

  useEffect(() => {
    if (!isExpanded || !mapsReady) return;
    const loaded = loadedMapsCache;
    const SuggestionAPI = loaded?.places?.AutocompleteSuggestion;
    if (!SuggestionAPI) return;

    const query = searchQuery.trim();
    if (query.length < 3) {
      setSuggestions([]);
      setSearchError('');
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchBusy(true);
      setSearchError('');
      if (!sessionTokenRef.current && loaded.places.AutocompleteSessionToken) {
        sessionTokenRef.current = new loaded.places.AutocompleteSessionToken();
      }
      void SuggestionAPI.fetchAutocompleteSuggestions({
        input: query,
        includedRegionCodes: ['lk'],
        sessionToken: sessionTokenRef.current ?? undefined,
      })
        .then(({ suggestions: items }) => {
          if (cancelled) return;
          setSuggestions(
            items
              .filter(item => item.placePrediction)
              .slice(0, 5)
              .map((item, idx) => {
                const pred = item.placePrediction!;
                return {
                  id: pred.placeId ?? String(idx),
                  label: pred.text?.toString() ?? 'Selected place',
                  toPlace: () => pred.toPlace(),
                };
              }),
          );
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
            setSearchError('Place search unavailable. Ensure Places API (New) is enabled.');
          }
        })
        .finally(() => {
          if (!cancelled) setSearchBusy(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [expanded, mapsReady, searchQuery]);

  async function handleSelectSuggestion(item: { label: string; toPlace: () => GooglePlaceNew }) {
    setSearchBusy(true);
    setSearchError('');
    try {
      const place = item.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'addressComponents', 'location'],
      });
      const parts = extractAddressParts(
        place.addressComponents,
        place.displayName,
        place.formattedAddress,
      );
      const patch: Partial<LocationPickerValue> = {};
      if (parts.address_line1) patch.address_line1 = parts.address_line1;
      if (parts.city) patch.city = parts.city;
      if (parts.postal_code) patch.postal_code = parts.postal_code;
      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        patch.latitude = lat;
        patch.longitude = lng;
        const pos = { lat, lng };
        mapRef.current?.setCenter(pos);
        mapRef.current?.setZoom(16);
        markerRef.current?.setPosition(pos);
        if (mapRef.current) markerRef.current?.setMap(mapRef.current);

        if (!parts.postal_code || !parts.city || !parts.address_line1) {
          if (loadedMapsCache?.Geocoder) {
            new loadedMapsCache.Geocoder().geocode({ location: pos }, (results, status) => {
              if (status !== 'OK' || !results?.length) {
                void applyNearestPostalFallback(lat, lng, !parts.postal_code, !parts.city);
                return;
              }
              const geoParts = extractPartsFromGeocodeResults(results);
              const geoPatch: Partial<LocationPickerValue> = {};
              if (!parts.address_line1 && geoParts.address_line1) geoPatch.address_line1 = geoParts.address_line1;
              if (!parts.city && geoParts.city) geoPatch.city = geoParts.city;
              if (!parts.postal_code && geoParts.postal_code) geoPatch.postal_code = geoParts.postal_code;
              if (Object.keys(geoPatch).length > 0) {
                onChangeRef.current(geoPatch);
              }
              if (!parts.postal_code && !geoParts.postal_code) {
                void applyNearestPostalFallback(lat, lng, true, !parts.city && !geoParts.city);
              }
            });
          } else {
            void applyNearestPostalFallback(lat, lng, !parts.postal_code, !parts.city);
          }
        }
      }
      onChangeRef.current(patch);
      setSearchQuery(item.label);
      setSuggestions([]);
      sessionTokenRef.current = null;
    } catch {
      setSearchError('Could not load details for that place. Try dropping a pin on the map.');
    } finally {
      setSearchBusy(false);
    }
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
      if (loadedMapsCache?.Geocoder) {
        new loadedMapsCache.Geocoder().geocode({ location: pos }, (results, status) => {
          const current = latestValueRef.current;
          if (status !== 'OK' || !results?.length) {
            void applyNearestPostalFallback(
              coords.latitude,
              coords.longitude,
              overwriteOnPin || !current.postal_code.trim(),
              overwriteOnPin || !current.city.trim(),
            );
            return;
          }
          const parts = extractPartsFromGeocodeResults(results);
          const patch: Partial<LocationPickerValue> = {};
          if ((overwriteOnPin || !current.address_line1.trim()) && parts.address_line1) {
            patch.address_line1 = parts.address_line1;
          }
          if ((overwriteOnPin || !current.city.trim()) && parts.city) {
            patch.city = parts.city;
          }
          if ((overwriteOnPin || !current.postal_code.trim()) && parts.postal_code) {
            patch.postal_code = parts.postal_code;
          }
          if (Object.keys(patch).length > 0) {
            onChangeRef.current(patch);
          }
          if (!parts.postal_code || !parts.city) {
            void applyNearestPostalFallback(
              coords.latitude,
              coords.longitude,
              !parts.postal_code && (overwriteOnPin || !current.postal_code.trim()),
              !parts.city && (overwriteOnPin || !current.city.trim()),
            );
          }
        });
      } else {
        const current = latestValueRef.current;
        void applyNearestPostalFallback(
          coords.latitude,
          coords.longitude,
          overwriteOnPin || !current.postal_code.trim(),
          overwriteOnPin || !current.city.trim(),
        );
      }
    } catch (cause) {
      setLinkError(cause instanceof Error ? cause.message : 'Could not resolve Google Maps link.');
    } finally {
      setLinkBusy(false);
    }
  }

  return (
    <div
      className="rounded-lg border border-border bg-surface p-4 space-y-3"
      data-testid={`${testIdPrefix}-picker`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <MapPin className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <span className="text-sm font-medium text-text">
            {label} map pin <span className="font-normal text-text-muted">(optional)</span>
          </span>
          {hasPin && (
            <Badge
              variant="success"
              className="font-mono text-xs tabular-nums"
              data-testid={`${testIdPrefix}-coords-badge`}
            >
              Exact pin · {value.latitude!.toFixed(5)}, {value.longitude!.toFixed(5)}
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
              className="min-h-9 px-2.5 text-xs text-text-muted hover:text-text"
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
          {!alwaysExpanded && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              className="min-h-9 px-3 text-xs"
              onClick={() => setExpanded(prev => !prev)}
              aria-expanded={isExpanded}
              data-testid={`${testIdPrefix}-toggle-map-btn`}
            >
              {isExpanded ? 'Hide map' : hasPin ? 'Adjust pin' : 'Pin on map'}
            </Button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-3 pt-1 tp-fade-up">
          {apiKey ? (
            <div className="relative space-y-1.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-muted"
                  aria-hidden="true"
                />
                <Input
                  ref={searchInputRef}
                  type="text"
                  role="combobox"
                  aria-expanded={suggestions.length > 0}
                  aria-controls={`${testIdPrefix}-suggestions`}
                  aria-activedescendant={
                    activeIndex >= 0 && suggestions[activeIndex]
                      ? `${testIdPrefix}-option-${activeIndex}`
                      : undefined
                  }
                  value={searchQuery}
                  disabled={disabled || !mapsReady}
                  aria-label={`${label} place search`}
                  placeholder="Search place or street in Sri Lanka…"
                  className="min-h-10 pl-9 pr-9 text-sm"
                  data-testid={`${testIdPrefix}-places-input`}
                  onChange={e => {
                    setSearchQuery(e.target.value);
                    setActiveIndex(-1);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown' && suggestions.length > 0) {
                      e.preventDefault();
                      setActiveIndex(prev => (prev + 1) % suggestions.length);
                    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                      e.preventDefault();
                      setActiveIndex(prev => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                    } else if (e.key === 'Escape') {
                      setSuggestions([]);
                      setActiveIndex(-1);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (activeIndex >= 0 && suggestions[activeIndex]) {
                        void handleSelectSuggestion(suggestions[activeIndex]);
                        setActiveIndex(-1);
                      }
                    }
                  }}
                />
                {searchBusy && (
                  <Loader2
                    className="pointer-events-none absolute right-3 top-3 h-4 w-4 animate-spin text-text-muted"
                    aria-hidden="true"
                  />
                )}
              </div>
              {suggestions.length > 0 && (
                <div
                  id={`${testIdPrefix}-suggestions`}
                  role="listbox"
                  aria-label={`${label} place suggestions`}
                  className="max-h-52 overflow-y-auto rounded-md border border-border bg-surface p-1"
                >
                  {suggestions.map((item, index) => (
                    <Button
                      key={item.id}
                      id={`${testIdPrefix}-option-${index}`}
                      type="button"
                      variant="ghost"
                      size="sm"
                      role="option"
                      aria-selected={index === activeIndex}
                      className={`min-h-10 h-auto w-full justify-start whitespace-normal px-3 py-2 text-left text-sm font-normal ${
                        index === activeIndex ? 'bg-surface-active text-text' : 'text-text'
                      }`}
                      onClick={() => {
                        void handleSelectSuggestion(item);
                        setActiveIndex(-1);
                      }}
                    >
                      {item.label}
                    </Button>
                  ))}
                </div>
              )}
              {searchError && (
                <p role="alert" className="text-xs text-status-error-ink">
                  {searchError}
                </p>
              )}
            </div>
          ) : (
            <p
              role="status"
              className="rounded-md border border-border bg-surface-subtle px-3 py-2.5 text-xs text-text-muted"
            >
              Interactive map &amp; place search will activate once <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> is set in <code className="font-mono">web/.env</code>. You can still paste a Google Maps link below.
            </p>
          )}

          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-muted"
                aria-hidden="true"
              />
              <Input
                type="url"
                value={linkInput}
                disabled={disabled || linkBusy}
                aria-label={`${label} Google Maps link`}
                placeholder="Paste Google Maps link (optional)"
                className="min-h-10 pl-9 text-sm"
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
              disabled={disabled || linkBusy || !linkInput.trim()}
              className="min-h-10 px-4 text-sm"
              onClick={() => void handleResolveLink()}
              data-testid={`${testIdPrefix}-resolve-link-btn`}
            >
              {linkBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Resolve'}
            </Button>
          </div>

          {linkError && (
            <p role="alert" className="text-xs text-status-error-ink">
              {linkError}
            </p>
          )}

          {apiKey && (
            <>
              {mapsError ? (
                <p role="alert" className="rounded-md border border-status-error-border bg-status-error-bg px-3 py-2.5 text-xs text-status-error-ink">
                  {mapsError}
                </p>
              ) : (
                <div
                  ref={mapContainerRef}
                  className="h-52 w-full overflow-hidden rounded-md border border-border bg-surface-subtle"
                  aria-label={`${label} location map`}
                />
              )}
              <p className="text-xs text-text-muted">
                {overwriteOnPin
                  ? 'Search a place, paste a link, or click/drag the pin to fill the address and postal code automatically.'
                  : 'Click the map or drag the pin to set exact coordinates. Only empty address fields are auto-filled.'}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
