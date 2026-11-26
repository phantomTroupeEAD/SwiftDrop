import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { DialogFooter } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ApiError } from "../api";
import {
  AdminDialog,
  Banner,
  Busy,
  FieldError,
  FieldHint,
} from "../admin-console/ui";
import {
  listCourierCandidates,
  onboardCourier,
  registerCourier,
  type CourierCandidate,
  type CourierCreateInput,
  type OnboardCourierInput,
  type VehicleType,
  type ZoneOption,
} from "./fleetApi";

// Adds a courier: defaults to one-step onboarding (creates COURIER account + fleet profile),
// with a toggle to link an existing COURIER account via candidates or manual UUID.

const VEHICLES: { value: VehicleType; label: string }[] = [
  { value: "MOTORCYCLE", label: "Motorcycle" },
  { value: "VAN", label: "Van" },
  { value: "TRUCK", label: "Truck" },
];
const CODE_MAX = 20; // employee_code column is VARCHAR(20)
const CAP_MIN = 1;
const CAP_MAX = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const E164 = /^\+[1-9]\d{6,14}$/;

interface Errors {
  displayName?: string;
  email?: string;
  phone?: string;
  password?: string;
  user?: string;
  code?: string;
  vehicle?: string;
  capacity?: string;
  zone?: string;
}

const FIELD_FOR: Record<string, keyof Errors> = {
  display_name: "displayName",
  email: "email",
  phone: "phone",
  password: "password",
  user_id: "user",
  employee_code: "code",
  vehicle_type: "vehicle",
  max_capacity: "capacity",
  current_zone_id: "zone",
};

interface AddCourierModalProps {
  token: string | null;
  /** Retained for backwards-compatibility; candidate listing is available for all staff */
  canListUsers?: boolean;
  zones: ZoneOption[];
  /** Accounts that already have a fleet profile, so they are not offered again. */
  existingIds: Set<string>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const AddCourierModal: React.FC<AddCourierModalProps> = ({
  token,
  zones,
  existingIds,
  onClose,
  onSaved,
}) => {
  const [linkExisting, setLinkExisting] = useState(false);
  const [candidates, setCandidates] = useState<CourierCandidate[] | null>(null);
  const [candidatesError, setCandidatesError] = useState<ApiError | null>(null);
  const [manualEntry, setManualEntry] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [userId, setUserId] = useState("");
  const [code, setCode] = useState("");
  const [vehicle, setVehicle] = useState<VehicleType>("MOTORCYCLE");
  const [capacity, setCapacity] = useState("");
  const [zone, setZone] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!linkExisting) return;
    let cancelled = false;
    listCourierCandidates(token)
      .then((res) => !cancelled && setCandidates(res))
      .catch((err) => {
        if (!cancelled) {
          setCandidatesError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "UNKNOWN", "Couldn't load courier candidates."),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, linkExisting]);

  const available = useMemo(
    () => (candidates ?? []).filter((c) => !existingIds.has(c.user_id)),
    [candidates, existingIds],
  );
  const noCandidates = candidates !== null && available.length === 0;

  const validate = (): Errors => {
    const e: Errors = {};
    if (linkExisting) {
      if (!userId.trim())
        e.user = manualEntry
          ? "Enter the courier account id."
          : "Choose a courier candidate.";
      else if (!UUID.test(userId.trim()))
        e.user =
          "The account id must look like 3fa85f64-5717-4562-b3fc-2c963f66afa6.";
    } else {
      if (!displayName.trim()) e.displayName = "Enter the courier's full name.";
      if (!email.trim() || !email.includes("@")) e.email = "Enter a valid email address.";
      if (phone.trim() && !E164.test(phone.trim()))
        e.phone = "Use international format, e.g. +94771234567.";
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
        e.password = "Use at least 8 characters with a letter and a number.";
    }
    if (!code.trim()) e.code = "Enter an employee code.";
    else if (code.trim().length > CODE_MAX)
      e.code = `Use at most ${CODE_MAX} characters.`;
    if (capacity.trim() !== "") {
      const n = Number(capacity);
      if (!Number.isInteger(n) || n < CAP_MIN || n > CAP_MAX)
        e.capacity = `Enter a whole number from ${CAP_MIN} to ${CAP_MAX}, or leave it blank.`;
    }
    if (!zone) e.zone = "Choose the zone this courier starts in.";
    return e;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBanner(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (linkExisting) {
        const input: CourierCreateInput = {
          user_id: userId.trim(),
          employee_code: code.trim(),
          vehicle_type: vehicle,
          max_capacity: capacity.trim() === "" ? 0 : Number(capacity),
          current_zone_id: zone,
        };
        const saved = await registerCourier(token, input);
        onSaved(`Courier ${saved.employee_code} added. They start off shift.`);
      } else {
        const input: OnboardCourierInput = {
          display_name: displayName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim() || undefined,
          employee_code: code.trim(),
          vehicle_type: vehicle,
          max_capacity: capacity.trim() === "" ? 0 : Number(capacity),
          current_zone_id: zone,
        };
        const saved = await onboardCourier(token, input);
        onSaved(`Courier ${saved.employee_code} (${email.trim()}) added. They start off shift.`);
      }
    } catch (err) {
      const api =
        err instanceof ApiError
          ? err
          : new ApiError(0, "UNKNOWN", "Couldn't add the courier. Try again.");
      const next: Errors = {};
      if (api.code === "EMAIL_ALREADY_EXISTS")
        next.email = "An account with this email already exists.";
      else if (api.code === "INVALID_EMAIL")
        next.email = "Enter a valid email address.";
      else if (api.code === "WEAK_PASSWORD")
        next.password = "Use at least 8 characters with a letter and a number.";
      else if (api.code === "INVALID_PHONE")
        next.phone = "Use international format, e.g. +94771234567.";
      else if (api.code === "COURIER_PROFILE_EXISTS")
        next.user = "This account already has a courier profile.";
      else if (api.code === "USER_NOT_A_COURIER")
        next.user =
          "This account does not have the Courier role. An admin can change it under Users and roles.";
      else if (api.code === "USER_NOT_FOUND")
        next.user = "No account has this id.";
      else if (api.code === "VALIDATION_FAILED") {
        for (const d of api.details) {
          const key = d.field ? FIELD_FOR[d.field] : undefined;
          if (key) next[key] = d.issue;
        }
      }
      setErrors(next);
      // Anything that is not tied to a field goes in a banner, with the reference id.
      if (Object.keys(next).length === 0) setBanner(api);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      title="Add a courier"
      description={
        linkExisting
          ? "Link a fleet profile to an existing account that has the Courier role. They start off shift."
          : "Create a Courier account and fleet profile in one step. They start off shift."
      }
      onClose={onClose}
      busy={saving}
      testId="fleet-add-dialog"
    >
      <form onSubmit={submit} noValidate>
        <div className="grid max-h-96 gap-4 overflow-y-auto px-5 py-5">
          {banner && (
            <Banner
              tone="err"
              reference={banner.correlationId}
              testId="fleet-add-error"
            >
              {banner.status === 403
                ? "Your account is not allowed to add couriers."
                : banner.message}
            </Banner>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              {linkExisting ? "Linking an existing Courier account" : "New Courier account"}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-auto p-0 text-xs text-text-muted hover:text-text"
              onClick={() => {
                setLinkExisting((v) => !v);
                setErrors({});
                setBanner(null);
              }}
              data-testid="fleet-toggle-link-mode"
            >
              {linkExisting ? "Create new courier account" : "Link existing account"}
            </Button>
          </div>

          {!linkExisting ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-1.5">
                <Label htmlFor="fleet-display-name">Full name</Label>
                <Input
                  id="fleet-display-name"
                  data-testid="fleet-add-name"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setErrors((x) => ({ ...x, displayName: undefined }));
                  }}
                  placeholder="Kasun Perera"
                  aria-invalid={Boolean(errors.displayName)}
                  aria-describedby={errors.displayName ? "fleet-name-error" : undefined}
                />
                {errors.displayName && <FieldError id="fleet-name-error">{errors.displayName}</FieldError>}
              </div>
              <div className="grid content-start gap-1.5">
                <Label htmlFor="fleet-email">Email</Label>
                <Input
                  id="fleet-email"
                  data-testid="fleet-add-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrors((x) => ({ ...x, email: undefined }));
                  }}
                  placeholder="kasun@swiftdrop.local"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "fleet-email-error" : undefined}
                />
                {errors.email && <FieldError id="fleet-email-error">{errors.email}</FieldError>}
              </div>
              <div className="grid content-start gap-1.5">
                <Label htmlFor="fleet-phone">Phone (optional)</Label>
                <Input
                  id="fleet-phone"
                  data-testid="fleet-add-phone"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setErrors((x) => ({ ...x, phone: undefined }));
                  }}
                  placeholder="+94771234567"
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "fleet-phone-error" : undefined}
                />
                {errors.phone && <FieldError id="fleet-phone-error">{errors.phone}</FieldError>}
              </div>
              <div className="grid content-start gap-1.5">
                <Label htmlFor="fleet-password">Temporary password</Label>
                <Input
                  id="fleet-password"
                  data-testid="fleet-add-password"
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrors((x) => ({ ...x, password: undefined }));
                  }}
                  placeholder="Min 8 chars, letter + digit"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "fleet-password-error" : undefined}
                />
                {errors.password && <FieldError id="fleet-password-error">{errors.password}</FieldError>}
              </div>
            </div>
          ) : (
            <div className="grid content-start gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="fleet-user">
                {manualEntry ? "Courier account id" : "Courier candidate"}
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto p-0 text-xs text-text-muted hover:text-text"
                onClick={() => {
                  setManualEntry(!manualEntry);
                  setUserId("");
                  setErrors((x) => ({ ...x, user: undefined }));
                }}
                data-testid="fleet-toggle-entry-mode"
              >
                {manualEntry
                  ? "Choose from eligible candidates"
                  : "Enter UUID manually"}
              </Button>
            </div>

            {!manualEntry ? (
              <>
                {candidatesError && (
                  <Banner tone="err" reference={candidatesError.correlationId}>
                    {candidatesError.message}
                  </Banner>
                )}
                {candidates === null && !candidatesError && (
                  <FieldHint>Loading eligible courier candidates…</FieldHint>
                )}
                {noCandidates && (
                  <Banner tone="info" testId="fleet-add-no-accounts">
                    Every account with the Courier role already has a profile.
                    Switch to &ldquo;Create new courier account&rdquo; above to add someone new.
                  </Banner>
                )}
                {available.length > 0 && (
                  <Select
                    value={userId}
                    onValueChange={(v) => {
                      setUserId(v);
                      setErrors((x) => ({ ...x, user: undefined }));
                    }}
                  >
                    <SelectTrigger
                      id="fleet-user"
                      data-testid="fleet-add-user"
                      aria-invalid={Boolean(errors.user)}
                      aria-describedby={
                        errors.user ? "fleet-user-error" : undefined
                      }
                    >
                      <SelectValue placeholder="Choose a candidate" />
                    </SelectTrigger>
                    <SelectContent>
                      {available.map((c) => (
                        <SelectItem key={c.user_id} value={c.user_id}>
                          {c.display_name || c.email} · {c.email}{" "}
                          {c.phone ? `(${c.phone})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </>
            ) : (
              <>
                <Input
                  id="fleet-user"
                  data-testid="fleet-add-user"
                  className="font-mono"
                  value={userId}
                  onChange={(e) => {
                    setUserId(e.target.value);
                    setErrors((x) => ({ ...x, user: undefined }));
                  }}
                  placeholder="3fa85f64-5717-4562-b3fc-2c963f66afa6"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.user)}
                  aria-describedby={
                    errors.user ? "fleet-user-error" : "fleet-user-hint"
                  }
                />
                {!errors.user && (
                  <FieldHint id="fleet-user-hint">
                    Enter the 36-character UUID of an account possessing the Courier role.
                  </FieldHint>
                )}
              </>
            )}
            {errors.user && (
              <FieldError id="fleet-user-error">{errors.user}</FieldError>
            )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-code">Employee code</Label>
              <Input
                id="fleet-code"
                data-testid="fleet-add-code"
                className="font-mono"
                value={code}
                maxLength={CODE_MAX + 10}
                onChange={(e) => {
                  setCode(e.target.value);
                  setErrors((x) => ({ ...x, code: undefined }));
                }}
                placeholder="CR-7001"
                autoComplete="off"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? "fleet-code-error" : undefined}
              />
              {errors.code && (
                <FieldError id="fleet-code-error">{errors.code}</FieldError>
              )}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-vehicle">Vehicle</Label>
              <Select
                value={vehicle}
                onValueChange={(v) => setVehicle(v as VehicleType)}
              >
                <SelectTrigger
                  id="fleet-vehicle"
                  data-testid="fleet-add-vehicle"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VEHICLES.map((v) => (
                    <SelectItem key={v.value} value={v.value}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-capacity">Capacity (parcels at once)</Label>
              <Input
                id="fleet-capacity"
                data-testid="fleet-add-capacity"
                className="font-mono tabular-nums"
                inputMode="numeric"
                value={capacity}
                onChange={(e) => {
                  setCapacity(e.target.value);
                  setErrors((x) => ({ ...x, capacity: undefined }));
                }}
                placeholder="Vehicle default"
                autoComplete="off"
                aria-invalid={Boolean(errors.capacity)}
                aria-describedby={
                  errors.capacity
                    ? "fleet-capacity-error"
                    : "fleet-capacity-hint"
                }
              />
              {errors.capacity ? (
                <FieldError id="fleet-capacity-error">
                  {errors.capacity}
                </FieldError>
              ) : (
                <FieldHint id="fleet-capacity-hint">
                  Leave blank to use the vehicle&apos;s default. Allowed:{" "}
                  {CAP_MIN} to {CAP_MAX}.
                </FieldHint>
              )}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-zone">Starting zone</Label>
              <Select
                value={zone}
                onValueChange={(v) => {
                  setZone(v);
                  setErrors((x) => ({ ...x, zone: undefined }));
                }}
              >
                <SelectTrigger
                  id="fleet-zone"
                  data-testid="fleet-add-zone"
                  aria-invalid={Boolean(errors.zone)}
                  aria-describedby={
                    errors.zone ? "fleet-zone-error" : undefined
                  }
                >
                  <SelectValue placeholder="Choose a zone" />
                </SelectTrigger>
                <SelectContent>
                  {zones.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name} ({z.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.zone && (
                <FieldError id="fleet-zone-error">{errors.zone}</FieldError>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={saving || (linkExisting && !manualEntry && noCandidates)}
            data-testid="fleet-add-save-btn"
          >
            {saving ? <Busy label="Adding..." /> : "Add courier"}
          </Button>
        </DialogFooter>
      </form>
    </AdminDialog>
  );
};
