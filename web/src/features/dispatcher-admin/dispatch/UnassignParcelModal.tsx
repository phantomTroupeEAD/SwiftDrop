import React, { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { DialogFooter } from '@/shared/components/ui/dialog';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { ApiError } from '../api';
import { AdminDialog, Banner, Busy, FieldError, FieldHint } from '../admin-console/ui';
import { cancelAssignment } from './dispatchApi';

const REASON_MAX = 500;

interface UnassignParcelModalProps {
  token: string | null;
  parcelId: string;
  trackingNumber: string;
  courierLabel?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

export const UnassignParcelModal: React.FC<UnassignParcelModalProps> = ({
  token,
  parcelId,
  trackingNumber,
  courierLabel,
  onClose,
  onDone,
}) => {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [banner, setBanner] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBanner(null);
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setReasonError('Enter a brief reason (at least 3 characters).');
      return;
    }
    if (trimmed.length > REASON_MAX) {
      setReasonError(`Use at most ${REASON_MAX} characters.`);
      return;
    }

    setSaving(true);
    try {
      await cancelAssignment(token, parcelId, trimmed);
      onDone(`Parcel ${trackingNumber} unassigned and returned to waiting queue.`);
    } catch (err) {
      const api = err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't unassign this parcel. Try again.");
      if (
        api.code === 'INVALID_PARCEL_STATE' &&
        /cannot cancel assignment when parcel is in status|PICKED_UP|IN_TRANSIT|OUT_FOR_DELIVERY|DELIVERED/i.test(
          api.message,
        )
      ) {
        setBanner(new ApiError(api.status, api.code, 'This parcel was already picked up and can no longer be unassigned.', api.correlationId));
      } else {
        setBanner(api);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      title={`Unassign parcel ${trackingNumber}`}
      description={
        courierLabel
          ? `Currently assigned to ${courierLabel}. Unassigning frees their capacity and returns the parcel to Waiting.`
          : 'Unassigning frees the courier capacity and returns the parcel to the waiting queue.'
      }
      onClose={onClose}
      busy={saving}
      testId="dispatch-unassign-dialog"
    >
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 px-5 py-5">
          {banner && (
            <Banner tone="err" reference={banner.correlationId} testId="dispatch-unassign-error">
              {banner.message}
            </Banner>
          )}
          <div className="grid content-start gap-1.5">
            <Label htmlFor="unassign-reason">Reason for unassigning</Label>
            <Textarea
              id="unassign-reason"
              data-testid="dispatch-unassign-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
              }}
              rows={3}
              placeholder="For example: courier vehicle breakdown, assigned wrong zone"
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? 'unassign-reason-error' : 'unassign-reason-hint'}
            />
            {reasonError ? (
              <FieldError id="unassign-reason-error">{reasonError}</FieldError>
            ) : (
              <FieldHint id="unassign-reason-hint">Recorded in the parcel audit history. Up to {REASON_MAX} characters.</FieldHint>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={saving} data-testid="dispatch-unassign-confirm-btn">
            {saving ? <Busy label="Unassigning…" /> : 'Unassign parcel'}
          </Button>
        </DialogFooter>
      </form>
    </AdminDialog>
  );
};
