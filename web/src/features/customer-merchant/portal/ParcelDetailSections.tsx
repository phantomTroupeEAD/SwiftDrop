import { CheckCircle2, ExternalLink, MapPin, Package, Phone, Truck } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import {
  formatVehicleType,
  formatWeightKg,
  formatZoneName,
  portalRequest,
} from './api';
import { ProofPhotoPreview } from './ProofPhotoPreview';
import type { ReceiptData, ReceiptParcelContext } from './OfficialReceiptDialog';
import { googleMapsPinUrl, hasCoordinates } from '@/shared/lib/google-maps';

export type AddressSnapshot = {
  contact_name: string;
  contact_phone: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  postal_code?: string;
  zone_id: string;
  instructions?: string;
  latitude?: number;
  longitude?: number;
};

export type CustomerParcelDetail = {
  id: string;
  tracking_number: string;
  recipient_name: string;
  recipient_phone: string;
  delivery_fee_cents: number;
  currency: string;
  origin_zone_id: string;
  destination_zone_id: string;
  service_level: string;
  weight: {
    actual_kg: number;
    volumetric_kg: number;
    chargeable_kg: number;
  };
  dimensions: {
    length_cm: number;
    width_cm: number;
    height_cm: number;
  };
  pickup: AddressSnapshot;
  dropoff: AddressSnapshot;
  item_description?: string;
  special_instructions?: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  courier?: {
    name: string;
    vehicle_type: string;
    phone?: string;
    assigned_at: string;
  };
  delivery?: {
    received_by_name?: string;
    proof_type?: string;
    proof_url?: string;
    delivered_at: string;
  };
  created_at: string;
  updated_at?: string;
};

export function formatMoney(currency: string, amountMinor: number): string {
  return `${currency || 'LKR'} ${(amountMinor / 100).toFixed(2)}`;
}

export async function fetchParcelReceipt(
  parcelId: string,
  token: string | null,
): Promise<ReceiptData> {
  return portalRequest<ReceiptData>(`/parcels/${encodeURIComponent(parcelId)}/receipt`, {
    token,
  });
}

export function toReceiptContext(detail: CustomerParcelDetail): ReceiptParcelContext {
  return {
    serviceLevel: detail.service_level,
    itemDescription: detail.item_description,
    specialInstructions: detail.special_instructions,
    chargeableWeightKg: detail.weight.chargeable_kg,
    dimensions: detail.dimensions,
    pickup: detail.pickup,
    dropoff: detail.dropoff,
    originZoneId: detail.origin_zone_id,
    destinationZoneId: detail.destination_zone_id,
  };
}

export function ParcelAddressCard({
  label,
  address,
  fallbackZone,
}: {
  label: string;
  address: AddressSnapshot;
  fallbackZone: string;
}) {
  const street = [address.address_line1, address.address_line2].filter(Boolean).join(', ');
  const zoneId = address.zone_id || fallbackZone;

  return (
    <div className="space-y-2 rounded-md border border-border bg-surface-subtle p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
          <MapPin className="size-3.5 text-primary" aria-hidden="true" />
          {label}
        </span>
        {zoneId && (
          <Badge variant="neutral" className="text-xs">
            {formatZoneName(zoneId)}
          </Badge>
        )}
      </div>
      <div className="space-y-1">
        <p className="font-medium text-text">{address.contact_name || '—'}</p>
        {address.contact_phone && (
          <p className="font-mono text-xs tabular-nums text-text-muted">{address.contact_phone}</p>
        )}
        {street && <p className="text-xs text-text-muted">{street}</p>}
        <p className="text-xs text-text-muted">
          {[address.city, address.postal_code].filter(Boolean).join(' · ') || '—'}
        </p>
        {hasCoordinates(address.latitude, address.longitude) && (
          <a
            href={googleMapsPinUrl(address.latitude!, address.longitude!)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 pt-0.5 font-mono text-xs tabular-nums text-primary hover:underline"
          >
            <span>View pin ({address.latitude!.toFixed(5)}, {address.longitude!.toFixed(5)})</span>
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        )}
        {address.instructions && (
          <p className="pt-1 text-xs text-text-muted">Note: {address.instructions}</p>
        )}
      </div>
    </div>
  );
}

export function ParcelFeeSection({ detail }: { detail: CustomerParcelDetail }) {
  return (
    <div className="space-y-2.5">
      <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
        <Package className="size-3.5 text-primary" aria-hidden="true" />
        Parcel &amp; fee
      </h3>
      <dl className="grid gap-3 rounded-md border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-text-muted">Chargeable weight</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-text">
            {formatWeightKg(detail.weight.chargeable_kg)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Dimensions (L×W×H)</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-text">
            {detail.dimensions.length_cm} × {detail.dimensions.width_cm} × {detail.dimensions.height_cm} cm
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Delivery fee</dt>
          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-text">
            {formatMoney(detail.currency, detail.delivery_fee_cents)}
          </dd>
        </div>
        {detail.item_description && (
          <div className="sm:col-span-3">
            <dt className="text-xs text-text-muted">Description</dt>
            <dd className="mt-0.5 text-text">{detail.item_description}</dd>
          </div>
        )}
        {detail.special_instructions && (
          <div className="sm:col-span-3">
            <dt className="text-xs text-text-muted">Special instructions</dt>
            <dd className="mt-0.5 text-text">{detail.special_instructions}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export function CourierDeliverySection({
  detail,
  token,
}: {
  detail: CustomerParcelDetail;
  token: string | null;
}) {
  const statusKey = detail.status.toUpperCase();
  const canShowCourierPhone =
    Boolean(detail.courier?.phone) &&
    ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(statusKey);

  return (
    <div className="space-y-2.5">
      <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted">
        <Truck className="size-3.5 text-primary" aria-hidden="true" />
        Courier &amp; proof of delivery
      </h3>
      {detail.courier ? (
        <dl className="grid gap-3 rounded-md border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-text-muted">Assigned courier</dt>
            <dd className="mt-0.5 font-medium text-text">{detail.courier.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Vehicle</dt>
            <dd className="mt-0.5">
              <Badge variant="neutral" className="text-xs">
                {formatVehicleType(detail.courier.vehicle_type)}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Assigned at</dt>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
              {new Date(detail.courier.assigned_at).toLocaleString('en-LK')}
            </dd>
          </div>
          {canShowCourierPhone && detail.courier.phone && (
            <div className="sm:col-span-3">
              <dt className="text-xs text-text-muted">Courier phone</dt>
              <dd className="mt-0.5">
                <a
                  href={`tel:${detail.courier.phone}`}
                  className="inline-flex items-center gap-1.5 font-mono text-sm font-medium tabular-nums text-primary hover:underline"
                >
                  <Phone className="size-3.5" aria-hidden="true" />
                  <span>{detail.courier.phone}</span>
                </a>
              </dd>
            </div>
          )}
          {detail.delivery && (
            <>
              <div>
                <dt className="inline-flex items-center gap-1 text-xs text-text-muted">
                  <CheckCircle2 className="size-3 text-status-success-ink" aria-hidden="true" />
                  Received by
                </dt>
                <dd className="mt-0.5 font-medium text-text">
                  {detail.delivery.received_by_name || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Proof type</dt>
                <dd className="mt-0.5 font-mono text-xs text-text">
                  {detail.delivery.proof_type || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Delivered at</dt>
                <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                  {new Date(detail.delivery.delivered_at).toLocaleString('en-LK')}
                </dd>
              </div>
              {detail.delivery.proof_url && (
                <div className="pt-1 sm:col-span-3">
                  <ProofPhotoPreview
                    proofUrl={detail.delivery.proof_url}
                    proofType={detail.delivery.proof_type}
                    trackingNumber={detail.tracking_number}
                    token={token}
                  />
                </div>
              )}
            </>
          )}
        </dl>
      ) : (
        <p className="rounded-md border border-border bg-surface-subtle px-4 py-3 text-xs text-text-muted">
          {statusKey === 'CREATED'
            ? 'Awaiting courier assignment.'
            : 'Courier details are unavailable for this shipment status.'}
        </p>
      )}
    </div>
  );
}
