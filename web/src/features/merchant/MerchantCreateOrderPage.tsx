import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Package,
  Plus,
  Printer,
  Store,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Switch } from '@/shared/components/ui/switch';
import { errorMessage, portalRequest } from '@/features/customer-merchant/portal/api';
import { BookingZone } from '@/features/customer-merchant/portal/BookingZone';
import { PortalErrorMessage, PortalLayout } from '@/features/customer-merchant/portal/PortalLayout';
import {
  copyOrderTrackingUrl,
  createIdempotencyKey,
  type CreatedMerchantOrder,
  formatLkr,
  normalizeSriLankanPhone,
  useCreateMerchantOrder,
  useMerchantProfile,
} from './merchantApi';
import { WaybillLabelSheet } from './WaybillLabelSheet';

const PARCEL_PRESETS = [
  { id: 'pouch', label: 'Small pouch', weight: '0.5', length: '25', width: '18', height: '5' },
  { id: 'medium', label: 'Medium box', weight: '2', length: '30', width: '25', height: '15' },
  { id: 'large', label: 'Large box', weight: '5', length: '45', width: '35', height: '25' },
] as const;

export function MerchantCreateOrderPage() {
  const { accessToken } = useAuth();
  const profileQuery = useMerchantProfile(accessToken);
  const createOrder = useCreateMerchantOrder(accessToken);

  const [useBusinessPickup, setUseBusinessPickup] = useState(true);
  const [merchantReference, setMerchantReference] = useState('');
  const [serviceLevel, setServiceLevel] = useState<'STANDARD' | 'EXPRESS'>('STANDARD');

  // Pickup state
  const [pickupName, setPickupName] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupCity, setPickupCity] = useState('');
  const [pickupPostal, setPickupPostal] = useState('');
  const [pickupZone, setPickupZone] = useState('');

  // Dropoff state
  const [dropoffName, setDropoffName] = useState('');
  const [dropoffPhone, setDropoffPhone] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [dropoffCity, setDropoffCity] = useState('');
  const [dropoffPostal, setDropoffPostal] = useState('');
  const [dropoffZone, setDropoffZone] = useState('');

  // Parcel state
  const [weightKg, setWeightKg] = useState('1');
  const [lengthCm, setLengthCm] = useState('25');
  const [widthCm, setWidthCm] = useState('20');
  const [heightCm, setHeightCm] = useState('10');
  const [description, setDescription] = useState('');

  const [error, setError] = useState('');
  const [created, setCreated] = useState<{
    order: CreatedMerchantOrder;
    dropoffName: string;
    dropoffPhone: string;
    dropoffAddress: string;
    dropoffCity: string;
    dropoffPostal: string;
    dropoffZone: string;
    pickupName: string;
    pickupPhone: string;
    pickupCity: string;
    pickupPostal: string;
    weightKg: number;
    serviceLevel: 'STANDARD' | 'EXPRESS';
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showLabel, setShowLabel] = useState(false);

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setPickupName((prev) => prev || p.business_name || '');
    setPickupPhone((prev) => prev || p.contact_phone || '');
    setPickupAddress((prev) => prev || p.address?.line1 || '');
    setPickupCity((prev) => prev || p.address?.city || '');
    setPickupPostal((prev) => prev || p.address?.postal_code || '00100');
  }, [profileQuery.data]);

  const resolveZoneForPostal = async (postal: string, currentZone: string): Promise<string> => {
    if (currentZone) return currentZone;
    if (!/^\d{5}$/.test(postal)) {
      throw new Error('Enter a valid 5-digit Sri Lankan postal code (e.g. 00300)');
    }
    const zone = await portalRequest<{ id: string }>(`/zones?postal_code=${encodeURIComponent(postal)}`);
    if (!zone?.id) {
      throw new Error(`Could not find a delivery zone for postal code ${postal}`);
    }
    return zone.id;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const normalizedPickupPhone = normalizeSriLankanPhone(pickupPhone);
      const normalizedDropoffPhone = normalizeSriLankanPhone(dropoffPhone);
      if (!/^\+[1-9][0-9]{7,14}$/.test(normalizedPickupPhone)) {
        throw new Error('Enter a valid pickup phone number (e.g. 077 123 4567)');
      }
      if (!/^\+[1-9][0-9]{7,14}$/.test(normalizedDropoffPhone)) {
        throw new Error('Enter a valid customer phone number (e.g. 077 123 4567)');
      }

      const [resolvedPickupZone, resolvedDropoffZone] = await Promise.all([
        resolveZoneForPostal(pickupPostal.trim(), pickupZone),
        resolveZoneForPostal(dropoffPostal.trim(), dropoffZone),
      ]);

      const weight = Number(weightKg);
      const length = Number(lengthCm);
      const width = Number(widthCm);
      const height = Number(heightCm);
      if (!Number.isFinite(weight) || weight <= 0 || weight > 30) {
        throw new Error('Weight must be between 0.01 and 30 kg');
      }
      if (![length, width, height].every((v) => Number.isFinite(v) && v > 0 && v <= 150)) {
        throw new Error('Parcel dimensions must be between 1 and 150 cm');
      }

      const result = await createOrder.mutateAsync({
        idempotencyKey: createIdempotencyKey(),
        payload: {
          merchant_reference: merchantReference.trim() || undefined,
          service_level: serviceLevel,
          pickup: {
            name: pickupName.trim(),
            phone: normalizedPickupPhone,
            address_lines: [pickupAddress.trim()],
            city: pickupCity.trim(),
            postal_code: pickupPostal.trim(),
            zone_id: resolvedPickupZone,
          },
          dropoff: {
            name: dropoffName.trim(),
            phone: normalizedDropoffPhone,
            address_lines: [dropoffAddress.trim()],
            city: dropoffCity.trim(),
            postal_code: dropoffPostal.trim(),
            zone_id: resolvedDropoffZone,
          },
          parcel: {
            weight_kg: weight,
            length_cm: length,
            width_cm: width,
            height_cm: height,
            description: description.trim() || 'Merchant parcel',
          },
        },
      });

      setCreated({
        order: result,
        dropoffName: dropoffName.trim(),
        dropoffPhone: normalizedDropoffPhone,
        dropoffAddress: dropoffAddress.trim(),
        dropoffCity: dropoffCity.trim(),
        dropoffPostal: dropoffPostal.trim(),
        dropoffZone: resolvedDropoffZone,
        pickupName: pickupName.trim(),
        pickupPhone: normalizedPickupPhone,
        pickupCity: pickupCity.trim(),
        pickupPostal: pickupPostal.trim(),
        weightKg: weight,
        serviceLevel,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : errorMessage(err));
    }
  };

  const resetForNextOrder = () => {
    setCreated(null);
    setMerchantReference('');
    setDropoffName('');
    setDropoffPhone('');
    setDropoffAddress('');
    setDropoffCity('');
    setDropoffPostal('');
    setDropoffZone('');
    setDescription('');
    setError('');
  };

  return (
    <PortalLayout
      title="Create order"
      subtitle="Book a single delivery with your business pickup address pre-filled"
      profile="merchant"
    >
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 rounded-full px-3 text-text-muted">
          <Link to="/portal/merchants/orders">
            <ArrowLeft className="size-4" strokeWidth={1.5} />
            Back to orders
          </Link>
        </Button>
      </div>

      {created ? (
        <Card className="mx-auto max-w-xl rounded-2xl border-status-success-border bg-surface tp-fade-up">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-full bg-status-success-bg text-status-success-ink">
                <CheckCircle2 className="size-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-text">Order booked</h2>
                <p className="text-sm text-text-muted">
                  Ready for pickup and courier dispatch
                </p>
              </div>
            </div>

            <dl className="grid gap-3 rounded-xl border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-muted">Tracking number</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-text">
                  {created.order.tracking_number}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Delivery fee</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-text">
                  {created.order.fee
                    ? formatLkr(created.order.fee.amount_minor, created.order.fee.currency)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Deliver to</dt>
                <dd className="mt-0.5 font-medium text-text">
                  {created.dropoffName} ({created.dropoffCity})
                </dd>
              </div>
              {created.order.merchant_reference && (
                <div>
                  <dt className="text-xs text-text-muted">Order reference</dt>
                  <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                    {created.order.merchant_reference}
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="gap-1.5 rounded-full px-5 tp-press"
                onClick={() => setShowLabel(true)}
              >
                <Printer className="size-4" strokeWidth={1.5} />
                Print QR label
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-1.5 rounded-full px-4 tp-press"
                onClick={() => {
                  void copyOrderTrackingUrl(created.order.tracking_number).then(() => {
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1500);
                  });
                }}
              >
                {copiedLink ? (
                  <Check className="size-4 text-status-success-ink" strokeWidth={1.5} />
                ) : (
                  <Copy className="size-4" strokeWidth={1.5} />
                )}
                {copiedLink ? 'Link copied' : 'Copy tracking link'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="gap-1.5 rounded-full px-4 tp-press"
                onClick={resetForNextOrder}
              >
                <Plus className="size-4" strokeWidth={1.5} />
                Create another
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="grid items-start gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Pickup Card */}
            <Card className="rounded-xl border-border bg-surface">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
                <div className="flex items-center gap-2">
                  <Store className="size-4 text-primary" strokeWidth={1.5} />
                  <CardTitle className="text-base">Pickup details</CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="use-business-pickup" className="text-xs text-text-muted">
                    Use business address
                  </Label>
                  <Switch
                    id="use-business-pickup"
                    checked={useBusinessPickup}
                    onCheckedChange={setUseBusinessPickup}
                  />
                </div>
              </CardHeader>
              <CardContent>
                {useBusinessPickup && profileQuery.data ? (
                  <div className="rounded-lg border border-border bg-surface-subtle p-3.5 text-sm space-y-1">
                    <p className="font-semibold text-text">{pickupName || profileQuery.data.business_name}</p>
                    <p className="font-mono text-xs tabular-nums text-text-muted">{pickupPhone}</p>
                    <p className="text-xs text-text-muted">
                      {[pickupAddress, pickupCity, pickupPostal].filter(Boolean).join(', ')}
                    </p>
                    <BookingZone postal={pickupPostal} selected={pickupZone} onSelect={setPickupZone} />
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pickup-name">Sender name</Label>
                      <Input id="pickup-name" required value={pickupName} onChange={(e) => setPickupName(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pickup-phone">Sender phone</Label>
                      <Input id="pickup-phone" required value={pickupPhone} onChange={(e) => setPickupPhone(e.target.value)} placeholder="077 123 4567" />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="pickup-address">Street address</Label>
                      <Input id="pickup-address" required value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pickup-city">City</Label>
                      <Input id="pickup-city" required value={pickupCity} onChange={(e) => setPickupCity(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pickup-postal">Postal code</Label>
                      <Input
                        id="pickup-postal"
                        required
                        maxLength={5}
                        inputMode="numeric"
                        value={pickupPostal}
                        onChange={(e) => {
                          setPickupPostal(e.target.value);
                          setPickupZone('');
                        }}
                        className="font-mono tabular-nums"
                        placeholder="00300"
                      />
                      <BookingZone postal={pickupPostal} selected={pickupZone} onSelect={setPickupZone} />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Customer Delivery Card */}
            <Card className="rounded-xl border-border bg-surface">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Customer delivery details</CardTitle>
                <CardDescription>Where the courier should deliver this parcel</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="dropoff-name">Customer name</Label>
                  <Input
                    id="dropoff-name"
                    required
                    value={dropoffName}
                    onChange={(e) => setDropoffName(e.target.value)}
                    placeholder="Nimal Perera"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dropoff-phone">Customer phone</Label>
                  <Input
                    id="dropoff-phone"
                    required
                    value={dropoffPhone}
                    onChange={(e) => setDropoffPhone(e.target.value)}
                    placeholder="077 987 6543"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="dropoff-address">Delivery address</Label>
                  <Input
                    id="dropoff-address"
                    required
                    value={dropoffAddress}
                    onChange={(e) => setDropoffAddress(e.target.value)}
                    placeholder="12 Temple Road"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dropoff-city">City</Label>
                  <Input
                    id="dropoff-city"
                    required
                    value={dropoffCity}
                    onChange={(e) => setDropoffCity(e.target.value)}
                    placeholder="Kandy"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dropoff-postal">Postal code</Label>
                  <Input
                    id="dropoff-postal"
                    required
                    maxLength={5}
                    inputMode="numeric"
                    value={dropoffPostal}
                    onChange={(e) => {
                      setDropoffPostal(e.target.value);
                      setDropoffZone('');
                    }}
                    className="font-mono tabular-nums"
                    placeholder="20000"
                  />
                  <BookingZone postal={dropoffPostal} selected={dropoffZone} onSelect={setDropoffZone} />
                </div>
              </CardContent>
            </Card>

            {/* Parcel Size & Item Card */}
            <Card className="rounded-xl border-border bg-surface">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Package className="size-4 text-primary" strokeWidth={1.5} />
                  <CardTitle className="text-base">Parcel size and item</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {PARCEL_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full text-xs"
                      onClick={() => {
                        setWeightKg(preset.weight);
                        setLengthCm(preset.length);
                        setWidthCm(preset.width);
                        setHeightCm(preset.height);
                      }}
                    >
                      {preset.label} ({preset.weight} kg)
                    </Button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="parcel-weight">Weight (kg)</Label>
                    <Input
                      id="parcel-weight"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="30"
                      required
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="parcel-length">Length (cm)</Label>
                    <Input
                      id="parcel-length"
                      type="number"
                      min="1"
                      max="150"
                      required
                      value={lengthCm}
                      onChange={(e) => setLengthCm(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="parcel-width">Width (cm)</Label>
                    <Input
                      id="parcel-width"
                      type="number"
                      min="1"
                      max="150"
                      required
                      value={widthCm}
                      onChange={(e) => setWidthCm(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="parcel-height">Height (cm)</Label>
                    <Input
                      id="parcel-height"
                      type="number"
                      min="1"
                      max="150"
                      required
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="parcel-description">What is inside</Label>
                  <Input
                    id="parcel-description"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Cotton shirt, Mobile accessories"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Summary Sidebar */}
          <aside className="space-y-4">
            <Card className="rounded-xl border-border bg-surface sticky top-24">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Order options</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="merchant-order-ref">Your order reference (optional)</Label>
                  <Input
                    id="merchant-order-ref"
                    value={merchantReference}
                    onChange={(e) => setMerchantReference(e.target.value)}
                    placeholder="e.g. ORD-1042"
                    className="font-mono text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="service-level">Delivery speed</Label>
                  <NativeSelect
                    id="service-level"
                    value={serviceLevel}
                    onChange={(e) => setServiceLevel(e.target.value as 'STANDARD' | 'EXPRESS')}
                  >
                    <option value="STANDARD">Standard delivery</option>
                    <option value="EXPRESS">Express delivery</option>
                  </NativeSelect>
                </div>

                <PortalErrorMessage message={error} />

                <Button
                  type="submit"
                  disabled={createOrder.isPending}
                  className="w-full min-h-12 rounded-xl font-semibold tp-press"
                  data-testid="merchant-create-order-submit"
                >
                  {createOrder.isPending ? 'Creating order' : 'Create order'}
                </Button>

                <p className="text-xs text-text-muted">
                  Shipping more than a few parcels?{' '}
                  <Link to="/portal/merchants/import" className="font-medium text-primary hover:underline">
                    Upload a CSV instead
                  </Link>
                </p>
              </CardContent>
            </Card>
          </aside>
        </form>
      )}

      {showLabel && created && (
        <WaybillLabelSheet
          labels={[
            {
              parcelId: created.order.parcel_id,
              trackingNumber: created.order.tracking_number,
              merchantReference: created.order.merchant_reference,
              serviceLevel: created.serviceLevel,
              feeFormatted: created.order.fee
                ? formatLkr(created.order.fee.amount_minor, created.order.fee.currency)
                : undefined,
              pickupName: created.pickupName,
              pickupPhone: created.pickupPhone,
              pickupCity: created.pickupCity,
              pickupPostal: created.pickupPostal,
              dropoffName: created.dropoffName,
              dropoffPhone: created.dropoffPhone,
              dropoffAddress: created.dropoffAddress,
              dropoffCity: created.dropoffCity,
              dropoffPostal: created.dropoffPostal,
              dropoffZoneId: created.dropoffZone,
              weightKg: created.weightKg,
            },
          ]}
          onClose={() => setShowLabel(false)}
        />
      )}
    </PortalLayout>
  );
}
