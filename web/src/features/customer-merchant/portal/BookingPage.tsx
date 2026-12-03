import { Textarea } from '@/shared/components/ui/textarea';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Clock, FileText, MapPin, Package, PenLine, Printer, Receipt as ReceiptIcon, Shirt } from 'lucide-react';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/app/providers/AuthContext';
import { queryClient } from '@/app/providers/QueryProvider';
import { usePortalStore } from '@/shared/stores/portalStore';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { BookingZone } from './BookingZone';
import { Stepper } from '@/shared/components/ui/stepper';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Button } from '@/shared/components/ui/button';
import { errorMessage, PortalError, portalRequest } from './api';
import { PortalErrorMessage, PortalLayout } from './PortalLayout';
import { LocationPicker } from '@/shared/components/LocationPicker';
import { hasCoordinates } from '@/shared/lib/google-maps';

const steps = ['Addresses', 'Parcel', 'Quote', 'Confirm'];
const categories = [
  { label: 'Documents', Icon: FileText },
  { label: 'Clothing', Icon: Shirt },
  { label: 'Other goods', Icon: Package },
];
const sizePresets = [
  { label: 'Envelope · 0.5 kg', weight: '0.5', length: '32', width: '24', height: '2' },
  { label: 'Small box · 2 kg', weight: '2', length: '30', width: '22', height: '15' },
  { label: 'Medium box · 5 kg', weight: '5', length: '42', width: '32', height: '24' },
];
const contacts = [
  ['pickup', 'Sender'], ['dropoff', 'Recipient'],
] as const;
const fields = [
  ['name', 'Full name', 'text'], ['phone', 'Phone', 'tel'],
  ['address', 'Street address', 'text'], ['city', 'City', 'text'],
  ['postal', 'Postal code', 'text'],
] as const;
const parcelFields = [
  ['weight', 'Weight (kg)', 30], ['length', 'Length (cm)', 150],
  ['width', 'Width (cm)', 150], ['height', 'Height (cm)', 150],
] as const;
const addressAutocomplete = {
  name: 'name',
  phone: 'tel',
  address: 'address-line1',
  city: 'address-level2',
  postal: 'postal-code',
} as const;

type Quote = { quote_id: string; fee_cents: number; currency: string; expires_at: string };
type Booking = { id?: string; tracking_number: string; status: string; item_description?: string; special_instructions?: string };
type Receipt = {
  receipt_number: string;
  barcode?: string;
  financial_summary: { total_fee_formatted: string };
  payment_status: string;
};

export function BookingPage() {
  const { accessToken, user } = useAuth();
  const [params] = useSearchParams();
  const weight = Number(params.get('weight_kg'));
  const prefillDimension = (name: string) => {
    const dimension = Number(params.get(name + '_cm'));
    return dimension >= 0.01 && dimension <= 150 ? String(dimension) : '';
  };
  const savedSession = usePortalStore((s) => s.bookingSession);
  const saveBookingSession = usePortalStore((s) => s.saveBookingSession);
  const clearBookingSession = usePortalStore((s) => s.clearBookingSession);
  const canRestore = Boolean(savedSession && (!savedSession.userId || savedSession.userId === user?.id) && !params.has('pickup_postal_code'));

  const [category, setCategory] = useState(() => (canRestore ? savedSession?.category ?? '' : ''));
  const [addressMode, setAddressMode] = useState<{ pickup: 'manual' | 'map'; dropoff: 'manual' | 'map' }>({
    pickup: 'manual',
    dropoff: 'manual',
  });
  const [step, setStep] = useState(() => {
    if (!canRestore) return 0;
    const s = savedSession?.step ?? 0;
    // Do not restore straight to quote/confirm steps since quotes expire; restore to step 0 or 1.
    return s > 1 ? 1 : s;
  });
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    if (canRestore && savedSession?.draft) {
      return savedSession.draft;
    }
    return {
      service: params.get('service_type') === 'EXPRESS' ? 'EXPRESS' : 'STANDARD',
      weight: weight >= 0.01 && weight <= 30 ? String(weight) : '',
      length: prefillDimension('length'),
      width: prefillDimension('width'),
      height: prefillDimension('height'),
      'pickup-postal': params.get('pickup_postal_code')?.match(/^\d{5}$/)?.[0] ?? '',
      'dropoff-postal': params.get('delivery_postal_code')?.match(/^\d{5}$/)?.[0] ?? '',
      'pickup-name': user?.display_name?.trim() || [user?.first_name, user?.last_name].filter(Boolean).join(' '),
      'pickup-phone': user?.phone ?? '',
    };
  });
  const [quote, setQuote] = useState<Quote & { pickupZone: string; dropoffZone: string }>();
  const [secondsRemaining, setSecondsRemaining] = useState<number>();
  useEffect(() => {
    if (!quote) return;
    const expiresAt = Date.parse(quote.expires_at);
    const tick = () => setSecondsRemaining(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [quote]);
  const [booking, setBooking] = useState<Booking>();
  useEffect(() => {
    if (booking) return;
    saveBookingSession({ userId: user?.id, step, category, draft });
  }, [booking, user?.id, step, category, draft, saveBookingSession]);
  const [receipt, setReceipt] = useState<Receipt>();
  const [receiptPending, setReceiptPending] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const bookingKey = useRef<string>();
  const requestPending = useRef(false);
  const money = quote && new Intl.NumberFormat('en-LK', { style: 'currency', currency: quote.currency })
    .format(quote.fee_cents / 100);

  const value = (key: string) => draft[key]?.trim() ?? '';
  function change(key: string, input: string) {
    setDraft(previous => ({ ...previous, [key]: input, ...(key.endsWith('-postal') ? { [key + '-zone']: '' } : {}) }));
    if (['weight', 'length', 'width', 'height', 'service'].includes(key) || key.includes('-postal')) setQuote(undefined);
    setError('');
  }
  function contact(prefix: string, zoneId: string) {
    const latRaw = value(prefix + '-lat');
    const lngRaw = value(prefix + '-lng');
    const lat = latRaw ? Number(latRaw) : undefined;
    const lng = lngRaw ? Number(lngRaw) : undefined;
    return {
      contact_name: value(prefix + '-name'),
      contact_phone: value(prefix + '-phone'),
      address_line1: value(prefix + '-address'),
      city: value(prefix + '-city'),
      postal_code: value(prefix + '-postal'),
      zone_id: zoneId,
      ...(hasCoordinates(lat, lng) ? { latitude: lat, longitude: lng } : {}),
    };
  }

  async function loadReceipt() {
    if (!booking?.id || !accessToken || receiptPending) return;
    setReceiptPending(true);
    setReceiptError('');
    try {
      setReceipt(undefined);
      const result = await portalRequest<Receipt | Blob>(`/parcels/${encodeURIComponent(booking.id)}/receipt`, {
        token: accessToken, acceptPdf: true, allowUnwrapped: true,
      });
      if (result instanceof Blob) {
        const url = URL.createObjectURL(result);
        const link = document.createElement('a');
        link.href = url;
        link.download = `swiftdrop-receipt-${booking.id}.pdf`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        return;
      }
      if (!result?.receipt_number || !result.financial_summary?.total_fee_formatted) {
        setReceiptError('The server did not return a complete receipt.');
        return;
      }
      setReceipt(result);
    } catch (cause) {
      setReceiptError(cause instanceof PortalError && cause.status === 404
        ? 'An official receipt is currently unavailable for this booking.'
        : errorMessage(cause));
    } finally {
      setReceiptPending(false);
    }
  }

  async function advance(event?: FormEvent<HTMLFormElement>, quoteOnly = false) {
    event?.preventDefault();
    if (requestPending.current) return;
    setError('');
    if (step === 0 && !quoteOnly) {
      if (contacts.some(([prefix]) => fields.some(([field]) => !value(prefix + '-' + field)))) {
        setError('Enter all sender and recipient details.');
        return;
      }
      setStep(1);
      return;
    }
    if (step === 2 && quote && Date.parse(quote.expires_at) > Date.now()) {
      const needsDetails = contacts.some(([prefix]) => fields.some(([field]) => !value(prefix + '-' + field))) || !value('description');
      setStep(needsDetails ? 0 : 3);
      return;
    }
    if (step === 1 && quote && Date.parse(quote.expires_at) > Date.now()) { setStep(2); return; }
    const weightNum = Number(value('weight'));
    const dimensions = {
      length_cm: Number(value('length')),
      width_cm: Number(value('width')),
      height_cm: Number(value('height')),
    };
    const serviceLevel = value('service');
    requestPending.current = true;
    setPending(true);
    try {
      if (step < 3) {
        const resolveZone = async (prefix: string, label: string) => {
          const selectedZone = value(prefix + '-postal-zone');
          if (selectedZone) return selectedZone;
          const postalCode = value(prefix + '-postal');
          try {
            const zone = await portalRequest<{ id: string }>(`/zones?postal_code=${encodeURIComponent(postalCode)}`);
            if (!zone?.id) throw new PortalError(`The service did not return a zone for the ${label} address.`, 200);
            return zone.id;
          } catch (cause) {
            throw new PortalError(`Couldn’t find a delivery zone for the ${label} address. ${errorMessage(cause)}`,
              cause instanceof PortalError ? cause.status : 0);
          }
        };
        const [pickupZone, dropoffZone] = await Promise.all([resolveZone('pickup', 'sender'), resolveZone('dropoff', 'recipient')]);
        const next = await portalRequest<Quote>('/pricing/quotes', {
          token: accessToken, method: 'POST',
          body: {
            origin_zone_id: pickupZone,
            destination_zone_id: dropoffZone,
            actual_weight_kg: weightNum,
            dimensions,
            service_level: serviceLevel,
          },
        });
        if (!next?.quote_id || !Number.isSafeInteger(next.fee_cents) || next.fee_cents < 0 || !/^[A-Z]{3}$/.test(next.currency)
          || !(Date.parse(next.expires_at) > Date.now())) {
          setError('The pricing service did not return a valid quote.');
          return;
        }
        setSecondsRemaining(Math.max(0, Math.ceil((Date.parse(next.expires_at) - Date.now()) / 1000)));
        setQuote({ ...next, pickupZone, dropoffZone });
        setStep(2);
      } else if (quote) {
        const pickup = contact('pickup', quote.pickupZone);
        const dropoff = contact('dropoff', quote.dropoffZone);
        if (!bookingKey.current && Date.parse(quote.expires_at) <= Date.now()) {
          setStep(2);
          setError('The quote has expired. Request a new quote to continue.');
          return;
        }
        bookingKey.current ??= crypto.randomUUID();
        const result = await portalRequest<Booking>('/parcels', {
          token: accessToken, method: 'POST', idempotencyKey: bookingKey.current,
          body: {
            quote_id: quote.quote_id,
            recipient_name: dropoff.contact_name,
            recipient_phone: dropoff.contact_phone,
            weight_kg: weightNum,
            dimensions,
            pickup,
            dropoff,
            item_description: value('description'),
            special_instructions: value('special-instructions'),
          },
        });
        if (!result?.tracking_number) {
          setError('No tracking number was returned. Retry this submission to check the booking.');
          return;
        }
        setBooking(result);
        clearBookingSession();
        void queryClient.invalidateQueries({ queryKey: ['parcels'] });
      }
    } catch (cause) {
      if (step === 3 && cause instanceof PortalError && [400, 422].includes(cause.status)) {
        bookingKey.current = undefined;
        if (quote && Date.parse(quote.expires_at) <= Date.now()) setStep(2);
      }
      setError(errorMessage(cause));
    } finally {
      requestPending.current = false;
      setPending(false);
    }
  }

  const assistantQuoteRequested = useRef(false);
  useEffect(() => {
    if (assistantQuoteRequested.current || step !== 0 || !accessToken) return;
    if (!params.has('pickup_postal_code') || !draft['pickup-postal'] || !draft['dropoff-postal']
        || parcelFields.some(([field]) => !draft[field])) return;
    assistantQuoteRequested.current = true;
    void advance(undefined, true);
  });

  return (
    <PortalLayout
      title="Book a parcel"
      subtitle="Lock your delivery rate for 15 minutes and schedule a doorstep pickup."
      profile="customer"
    >
      {booking ? (
        <Card className="rounded-lg border-border bg-surface tp-fade-up" aria-live="polite" data-testid="booking-confirmation">
          <CardHeader className="border-b border-border-subtle px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-status-success-bg text-status-success-ink">
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-semibold text-text">Booking confirmed</h2>
                  <p className="text-sm text-text-muted">Your parcel is registered and ready for pickup.</p>
                </div>
              </div>
              <Badge variant="success" showDot>Booked</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5 p-6">
            <div className="rounded-md border border-border bg-surface-subtle p-4">
              <span className="text-xs font-medium text-text-muted">Tracking number</span>
              <p className="mt-1 font-mono text-xl font-semibold tracking-tight tabular-nums text-text">
                <strong data-testid="booking-confirmation-tracking-no">{booking.tracking_number}</strong>
              </p>
            </div>

            {(booking.item_description || booking.special_instructions) && (
              <dl className="grid gap-3 rounded-md border border-border bg-surface p-4 text-sm sm:grid-cols-2">
                {booking.item_description && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Parcel contents</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-text">{booking.item_description}</dd>
                  </div>
                )}
                {booking.special_instructions && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Special instructions</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-text">{booking.special_instructions}</dd>
                  </div>
                )}
              </dl>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button asChild className="group h-10 gap-2 rounded-full px-5 tp-press">
                <Link to={`/track/${encodeURIComponent(booking.tracking_number)}`}>
                  <span>Track this parcel</span>
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </Button>
              {booking.id && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 gap-2 rounded-full px-5 tp-press"
                  disabled={receiptPending}
                  onClick={loadReceipt}
                  data-testid="booking-receipt-btn"
                >
                  <ReceiptIcon className="size-4" aria-hidden="true" />
                  {receiptPending ? 'Loading receipt…' : receiptError ? 'Retry receipt' : 'View receipt'}
                </Button>
              )}
            </div>

            <PortalErrorMessage message={receiptError} />

            {receipt && (
              <Dialog open onOpenChange={open => { if (!open) setReceipt(undefined); }}>
                <DialogContent className="space-y-4 p-6" data-testid="booking-receipt">
                  <div className="flex items-center gap-2.5 border-b border-border pb-3">
                    <SwiftDropLogoMark className="size-7" />
                    <span className="font-display text-base font-semibold tracking-tight text-text">SwiftDrop</span>
                  </div>
                  <div>
                    <DialogTitle>Booking receipt</DialogTitle>
                    <DialogDescription className="font-mono text-xs tabular-nums">
                      {booking.tracking_number}
                    </DialogDescription>
                  </div>
                  <dl className="grid gap-3 rounded-md border border-border bg-surface-subtle p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-text-muted">Receipt number</dt>
                      <dd className="font-mono font-medium tabular-nums text-text">{receipt.receipt_number}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-text-muted">Total</dt>
                      <dd className="font-mono font-semibold tabular-nums text-text">{receipt.financial_summary.total_fee_formatted}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-text-muted">Payment status</dt>
                      <dd><Badge variant="neutral">{receipt.payment_status}</Badge></dd>
                    </div>
                    {receipt.barcode && (
                      <div className="flex items-center justify-between gap-2 border-t border-border-subtle pt-2">
                        <dt className="text-text-muted">Barcode value</dt>
                        <dd className="font-mono text-xs tabular-nums text-text">{receipt.barcode}</dd>
                      </div>
                    )}
                  </dl>
                  <Button type="button" variant="outline" className="w-full gap-2 rounded-full tp-press" onClick={() => window.print()}>
                    <Printer className="size-4" aria-hidden="true" />
                    Print receipt
                  </Button>
                </DialogContent>
              </Dialog>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <Stepper steps={steps} current={step} />
          <form
            className="rounded-lg border border-border bg-surface p-4 sm:p-6 tp-fade-up"
            onSubmit={event => { void advance(event); }}
            data-testid="booking-wizard"
          >
            {step === 0 && (
              <div className="grid gap-5 md:grid-cols-2">
                {contacts.map(([prefix, label]) => {
                  const mode = addressMode[prefix];
                  const contactFields = fields.filter(([field]) => field === 'name' || field === 'phone');
                  const locationFields = fields.filter(([field]) => field !== 'name' && field !== 'phone');
                  return (
                    <div
                      key={prefix}
                      className="min-w-0 rounded-lg border border-border bg-surface-subtle p-5"
                    >
                      <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
                        <MapPin className="size-4 text-primary" aria-hidden="true" />
                        <h2 className="font-display text-base font-semibold text-text">
                          {label === 'Sender' ? 'Pickup address' : 'Delivery address'}
                        </h2>
                      </div>
                      <fieldset disabled={pending} className="min-w-0 space-y-4 border-0 p-0">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {contactFields.map(([field, name, type]) => {
                          const key = prefix + '-' + field;
                          return (
                            <label className="space-y-1.5 text-sm font-medium text-text" key={key}>
                              <span className="block">{name}</span>
                              <Input
                                required
                                type={type}
                                name={key}
                                value={draft[key] ?? ''}
                                data-testid={`booking-${key}-input`}
                                placeholder={field === 'phone' ? 'e.g. +94771234567' : undefined}
                                autoComplete={`section-${prefix} ${addressAutocomplete[field]}`}
                                pattern={field === 'phone' ? '[+]?[0-9]{9,15}' : undefined}
                                onChange={event => change(key, event.target.value)}
                              />
                            </label>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-text-muted">Address input method</span>
                        <div
                          className="grid grid-cols-2 gap-1 rounded-full border border-border bg-surface-active p-1"
                          role="group"
                          aria-label={`${label === 'Sender' ? 'Pickup' : 'Delivery'} location method`}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            aria-pressed={mode === 'manual'}
                            data-testid={`booking-${prefix}-mode-manual`}
                            className={`h-9 justify-center gap-2 rounded-full text-xs sm:text-sm ${
                              mode === 'manual'
                                ? 'border border-border bg-surface font-semibold text-text shadow-sm hover:bg-surface'
                                : 'border border-transparent bg-transparent font-medium text-text-muted hover:bg-surface-subtle hover:text-text'
                            }`}
                            onClick={() => setAddressMode(prev => ({ ...prev, [prefix]: 'manual' }))}
                          >
                            <PenLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Enter address
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-pressed={mode === 'map'}
                            data-testid={`booking-${prefix}-mode-map`}
                            className={`h-9 justify-center gap-2 rounded-full text-xs sm:text-sm ${
                              mode === 'map'
                                ? 'border border-border bg-surface font-semibold text-text shadow-sm hover:bg-surface'
                                : 'border border-transparent bg-transparent font-medium text-text-muted hover:bg-surface-subtle hover:text-text'
                            }`}
                            onClick={() => setAddressMode(prev => ({ ...prev, [prefix]: 'map' }))}
                          >
                            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Search on map
                          </Button>
                        </div>
                      </div>

                      {mode === 'map' && (
                        <LocationPicker
                          label={label === 'Sender' ? 'Pickup' : 'Delivery'}
                          token={accessToken}
                          disabled={pending}
                          alwaysExpanded
                          overwriteOnPin
                          testIdPrefix={`booking-${prefix}-location`}
                          value={{
                            address_line1: draft[prefix + '-address'] ?? '',
                            city: draft[prefix + '-city'] ?? '',
                            postal_code: draft[prefix + '-postal'] ?? '',
                            latitude: draft[prefix + '-lat'] ? Number(draft[prefix + '-lat']) : undefined,
                            longitude: draft[prefix + '-lng'] ? Number(draft[prefix + '-lng']) : undefined,
                          }}
                          onChange={patch => {
                            setDraft(previous => {
                              const next = { ...previous };
                              if (patch.address_line1 !== undefined) next[prefix + '-address'] = patch.address_line1;
                              if (patch.city !== undefined) next[prefix + '-city'] = patch.city;
                              if (patch.postal_code !== undefined) {
                                next[prefix + '-postal'] = patch.postal_code;
                                next[prefix + '-postal-zone'] = '';
                              }
                              if ('latitude' in patch) next[prefix + '-lat'] = patch.latitude !== undefined ? String(patch.latitude) : '';
                              if ('longitude' in patch) next[prefix + '-lng'] = patch.longitude !== undefined ? String(patch.longitude) : '';
                              return next;
                            });
                            if (patch.postal_code !== undefined) setQuote(undefined);
                            setError('');
                          }}
                        />
                      )}

                      {mode === 'map' && (
                        <p className="pt-1 text-xs font-medium text-text-muted">
                          Resolved address <span className="font-normal">(verify or edit if needed)</span>
                        </p>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        {locationFields.map(([field, name, type]) => {
                          const key = prefix + '-' + field;
                          return (
                            <label
                              className={`space-y-1.5 text-sm font-medium text-text ${field === 'address' ? 'sm:col-span-2' : ''}`}
                              key={key}
                            >
                              <span className="block">{name}</span>
                              <Input
                                required
                                type={type}
                                name={key}
                                value={draft[key] ?? ''}
                                data-testid={`booking-${key}-input`}
                                placeholder={field === 'postal' ? 'e.g. 00100' : undefined}
                                autoComplete={`section-${prefix} ${addressAutocomplete[field]}`}
                                inputMode={field === 'postal' ? 'numeric' : undefined}
                                pattern={field === 'postal' ? '[0-9]{5}' : undefined}
                                maxLength={field === 'postal' ? 5 : undefined}
                                className={field === 'postal' ? 'font-mono tabular-nums' : undefined}
                                onChange={event => change(key, event.target.value)}
                              />
                            </label>
                          );
                        })}
                      </div>

                      <BookingZone
                        postal={value(prefix + '-postal')}
                        selected={value(prefix + '-postal-zone')}
                        onSelect={id => change(prefix + '-postal-zone', id)}
                      />
                      </fieldset>
                    </div>
                  );
                })}
              </div>
            )}

            {step === 1 && (
              <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tp-fade-up" disabled={pending}>
                <div className="col-span-full">
                  <h2 className="mb-2.5 font-display text-base font-semibold text-text">Package category</h2>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {categories.map(({ label, Icon }) => (
                      <Button
                        key={label}
                        type="button"
                        className="min-h-11 justify-start gap-2 tp-press"
                        variant={category === label ? 'default' : 'outline'}
                        aria-pressed={category === label}
                        onClick={() => {
                          setCategory(label);
                          change('description', label);
                        }}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{label}</span>
                      </Button>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-text-muted">Quick size presets:</span>
                    {sizePresets.map(preset => (
                      <Button
                        key={preset.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-full px-3 text-xs tp-press"
                        onClick={() => {
                          setDraft(previous => ({
                            ...previous,
                            weight: preset.weight,
                            length: preset.length,
                            width: preset.width,
                            height: preset.height,
                          }));
                          setQuote(undefined);
                          setError('');
                        }}
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {parcelFields.map(([key, label, max]) => (
                  <label className="space-y-1.5 text-sm font-medium text-text" key={key}>
                    <span className="block">{label}</span>
                    <Input
                      required
                      type="number"
                      min="0.01"
                      max={max}
                      step="0.01"
                      className="font-mono tabular-nums"
                      value={draft[key] ?? ''}
                      data-testid={`booking-${key}-input`}
                      onChange={event => change(key, event.target.value)}
                    />
                  </label>
                ))}

                <label className="space-y-1.5 text-sm font-medium text-text sm:col-span-2">
                  <span className="block">Description</span>
                  <Input
                    required
                    value={draft.description ?? ''}
                    data-testid="booking-description-input"
                    onChange={event => {
                      setCategory('');
                      change('description', event.target.value);
                    }}
                  />
                </label>

                <label className="space-y-1.5 text-sm font-medium text-text sm:col-span-2">
                  <span className="block">Service</span>
                  <NativeSelect
                    value={draft.service}
                    data-testid="booking-service-select"
                    onChange={event => change('service', event.target.value)}
                  >
                    <option value="STANDARD">Standard — 2–3 business days</option>
                    <option value="EXPRESS">Express — Next-day priority</option>
                  </NativeSelect>
                </label>

                <label className="col-span-full space-y-1.5 text-sm font-medium text-text">
                  <span className="block">Special instructions (optional)</span>
                  <Textarea
                    value={draft['special-instructions'] ?? ''}
                    data-testid="booking-special-instructions-input"
                    placeholder="Add any handling or delivery instructions"
                    onChange={event => change('special-instructions', event.target.value)}
                  />
                </label>
              </fieldset>
            )}

            {step === 2 && quote && (
              <div className="space-y-4 tp-fade-up">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold text-text">Delivery quote</h2>
                  {secondsRemaining !== undefined && secondsRemaining > 0 && (
                    <Badge variant="active" className="font-mono tabular-nums">
                      <Clock className="size-3.5" aria-hidden="true" />
                      <span data-testid="booking-quote-countdown" role="timer">
                        {Math.floor(secondsRemaining / 60)}:{String(secondsRemaining % 60).padStart(2, '0')} remaining
                      </span>
                    </Badge>
                  )}
                </div>
                {(!value('pickup-address') || !value('dropoff-address') || !value('description')) && (
                  <p className="text-sm text-text-muted">Continue to complete your addresses and parcel details.</p>
                )}
                <div className="rounded-lg border border-chrome-line bg-chrome p-6 text-chrome-foreground">
                  <span className="font-mono text-xs font-medium text-chrome-accent">Rate locked</span>
                  <p
                    className="mt-1.5 font-mono text-3xl font-semibold tracking-tight tabular-nums text-chrome-foreground sm:text-4xl"
                    data-testid="quote-price-cents"
                    data-amount-cents={quote.fee_cents}
                  >
                    {money}
                  </p>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4 tp-fade-up">
                <h2 className="font-display text-xl font-semibold text-text">Review your booking</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border border-border bg-surface-subtle p-4 text-sm">
                    <span className="text-xs font-medium text-text-muted">Pickup</span>
                    <p className="mt-1 font-medium text-text">{value('pickup-name')}</p>
                    <p className="text-text-muted">
                      {value('pickup-address')}, {value('pickup-city')}
                    </p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-4 text-sm">
                    <span className="text-xs font-medium text-text-muted">Delivery</span>
                    <p className="mt-1 font-medium text-text">{value('dropoff-name')}</p>
                    <p className="text-text-muted">
                      {value('dropoff-address')}, {value('dropoff-city')}
                    </p>
                  </div>
                </div>
                <Separator />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface p-4 text-sm">
                  <div>
                    <span className="text-xs font-medium text-text-muted">Parcel &amp; tariff</span>
                    <p className="mt-0.5 font-medium text-text">
                      {value('description')} · <span className="font-mono tabular-nums">{value('weight')} kg</span>
                    </p>
                  </div>
                  <p className="font-mono text-lg font-semibold tabular-nums text-text">{money}</p>
                </div>
                {value('special-instructions') && (
                  <p className="rounded-sm border border-border bg-surface-subtle px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words text-text">
                    <strong className="font-semibold">Special instructions:</strong> {value('special-instructions')}
                  </p>
                )}
                {bookingKey.current && error && (
                  <p className="text-sm text-text-muted">
                    Retry this booking to reuse the same request and avoid a duplicate.
                  </p>
                )}
              </div>
            )}

            <PortalErrorMessage message={error} />

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
              {step > 0 && (
                <Button
                  variant="outline"
                  type="button"
                  className="h-10 rounded-full px-5 tp-press"
                  data-testid="booking-back-btn"
                  disabled={pending || Boolean(bookingKey.current)}
                  onClick={() => {
                    setStep(step - 1);
                    setError('');
                  }}
                >
                  Back
                </Button>
              )}
              {quote && secondsRemaining === 0 && !bookingKey.current && (
                <p role="status" className="text-sm text-status-warning-ink">
                  Quote expired. {step === 3 ? 'Go back to request a new quote.' : 'Request a new quote to continue.'}
                </p>
              )}
              <Button
                className="group h-10 gap-2 rounded-full px-5 tp-press"
                disabled={pending || (step === 3 && secondsRemaining === 0 && !bookingKey.current)}
                data-testid={step === 3 ? 'booking-submit-btn' : 'booking-next-btn'}
              >
                <span>
                  {pending
                    ? step === 3
                      ? 'Confirming booking…'
                      : 'Getting quote…'
                    : step === 2 && quote && Date.parse(quote.expires_at) <= Date.now()
                      ? 'Get a new quote'
                      : ['Continue to parcel details', 'Get quote', 'Review booking', 'Confirm booking'][step]}
                </span>
                {!pending && <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />}
              </Button>
            </div>
          </form>
        </>
      )}
    </PortalLayout>
  );
}
