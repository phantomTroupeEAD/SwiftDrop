import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, RefreshCw, Search } from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { DialogFooter } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import type { Role, User } from '@/shared/types/auth';
import { ApiError } from '../api';
import { listZoneOptions, onboardCourier, type VehicleType, type ZoneOption } from '../fleet/fleetApi';
import { changeUserRole, createUser, deleteUser, listUsers, setUserStatus } from './consoleApi';
import { downloadCsv } from './csvExport';
import { AdminDialog, Banner, Busy, FieldError, FieldHint } from './ui';

const PER_PAGE_CHOICES = ['10', '20', '50', '100'];

const ROLES: Role[] = ['CUSTOMER', 'COURIER', 'DISPATCHER', 'MERCHANT', 'ADMIN'];

const ROLE_HELP: Record<Role, string> = {
  CUSTOMER: 'Books and tracks parcels',
  COURIER: 'Delivers parcels in the field',
  DISPATCHER: 'Assigns couriers to parcels',
  MERCHANT: 'Ships on behalf of a business',
  ADMIN: 'Full system administration',
};

interface UsersPanelProps {
  token: string | null;
  currentUserId: string | undefined;
  onNotice: (message: string) => void;
  onChanged: () => void;
}

function displayName(u: User): string {
  return u.display_name || [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Unnamed user';
}

export const UsersPanel: React.FC<UsersPanelProps> = ({ token, currentUserId, onNotice, onChanged }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [roleCounts, setRoleCounts] = useState<{ all: number; dispatcher: number; courier: number; merchant: number } | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [query, setQuery] = useState('');
  const [roleUser, setRoleUser] = useState<User | null>(null);
  const [suspendUser, setSuspendUser] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [creating, setCreating] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [rowError, setRowError] = useState<ApiError | null>(null);

  // Role counts only change when users change, not when the page or filter does, so they are
  // fetched once per token and on an explicit refresh instead of on every page change.
  const countsFor = useRef<string | null | undefined>(undefined);

  const load = useCallback(async (refreshCounts = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const needCounts = refreshCounts || countsFor.current !== token;
      const [res, allRes, dispRes, courRes, merchRes] = await Promise.all([
        listUsers(token, roleFilter === 'ALL' ? undefined : roleFilter, perPage, (page - 1) * perPage),
        needCounts ? listUsers(token, undefined, 1, 0) : null,
        needCounts ? listUsers(token, 'DISPATCHER', 1, 0) : null,
        needCounts ? listUsers(token, 'COURIER', 1, 0) : null,
        needCounts ? listUsers(token, 'MERCHANT', 1, 0) : null,
      ]);
      setUsers(res.users);
      setTotal(res.total);
      if (allRes && dispRes && courRes && merchRes) {
        countsFor.current = token;
        setRoleCounts({
          all: allRes.total,
          dispatcher: dispRes.total,
          courier: courRes.total,
          merchant: merchRes.total,
        });
      }
    } catch (err) {
      setLoadError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load users. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, roleFilter, page, perPage]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === 'ACTIVE' && u.status === 'SUSPENDED') return false;
      if (statusFilter === 'SUSPENDED' && u.status !== 'SUSPENDED') return false;
      if (!q) return true;
      return displayName(u).toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q);
    });
  }, [users, query, statusFilter]);

  const filtered = roleFilter !== 'ALL' || statusFilter !== 'ALL' || query.trim() !== '';
  const resetFilters = () => {
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setQuery('');
    setPage(1);
  };

  const reactivate = async (u: User) => {
    setRowBusy(u.id);
    setRowError(null);
    try {
      await setUserStatus(token, u.id, 'ACTIVE');
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, status: 'ACTIVE' } : x)));
      onNotice(`Account ${u.email} is active again.`);
      onChanged();
    } catch (err) {
      setRowError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't reactivate the account. Try again."));
    } finally {
      setRowBusy(null);
    }
  };

  const showEmpty = !loading && !loadError && visible.length === 0;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { key: 'ALL' as const, label: 'All accounts', value: roleCounts?.all ?? total },
          { key: 'DISPATCHER' as const, label: 'Dispatchers', value: roleCounts?.dispatcher ?? 0 },
          { key: 'COURIER' as const, label: 'Couriers', value: roleCounts?.courier ?? 0 },
          { key: 'MERCHANT' as const, label: 'Merchants', value: roleCounts?.merchant ?? 0 },
        ].map((tile) => {
          const active = roleFilter === tile.key;
          return (
            <Button
              key={tile.key}
              type="button"
              variant="outline"
              onClick={() => {
                setRoleFilter(tile.key);
                setPage(1);
              }}
              className={`h-auto flex-col items-start justify-start rounded-lg p-4 text-left font-normal shadow-none transition-colors ${
                active ? 'border-primary bg-surface ring-1 ring-primary' : 'border-border bg-surface hover:bg-surface-subtle'
              }`}
            >
              <div className="text-xs font-medium text-text-muted">{tile.label}</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                {roleCounts ? tile.value : '—'}
              </div>
            </Button>
          );
        })}
      </div>

    <Card role="region" aria-labelledby="users-title">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="grid gap-1.5">
          <CardTitle id="users-title">Users and access</CardTitle>
          <CardDescription>Manage user accounts, roles, and access</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {visible.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() =>
                downloadCsv(
                  'swiftdrop-users.csv',
                  ['ID', 'Name', 'Email', 'Role', 'Status', 'Tenant ID'],
                  visible.map((u) => [u.id, displayName(u), u.email, u.role, u.status, u.tenant_id ?? '']),
                )
              }
            >
              <Download size={14} strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">Export CSV</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void load(true)}
            disabled={loading}
            aria-label="Refresh users"
            title="Refresh users"
          >
            <RefreshCw size={15} strokeWidth={1.5} className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
          </Button>
          <Button type="button" onClick={() => setCreating(true)} data-testid="admin-users-add-btn">
            <Plus size={15} strokeWidth={1.5} aria-hidden="true" /> Add user
          </Button>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="users-search">Search this page</Label>
            <div className="relative">
              <Search size={15} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
              <Input
                id="users-search"
                data-testid="admin-users-search"
                type="search"
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, email or user ID"
                aria-describedby="users-search-hint"
              />
            </div>
            <FieldHint id="users-search-hint">The user list has no server search, so this looks only at the accounts on the current page.</FieldHint>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="users-role">Role</Label>
            <Select
              value={roleFilter}
              onValueChange={(v) => {
                setRoleFilter(v as Role | 'ALL');
                setPage(1);
              }}
            >
              <SelectTrigger id="users-role" data-testid="admin-users-role-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All roles</SelectItem>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="users-status">Status</Label>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'ALL' | 'ACTIVE' | 'SUSPENDED')}>
              <SelectTrigger id="users-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <p className="sr-only" role="status">
          {loading ? 'Loading users…' : `${visible.length} users shown`}
        </p>

        {loadError && (
          <Banner
            tone="err"
            reference={loadError.correlationId}
            action={
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => void load(true)}>
                  Retry
                </Button>
              </div>
            }
          >
            {loadError.status === 403 ? 'Your account is not allowed to view users.' : loadError.message || "Couldn't load users. Try again."}
          </Banner>
        )}
        {rowError && (
          <Banner tone="err" reference={rowError.correlationId}>
            {rowError.message}
          </Banner>
        )}

        {showEmpty ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center">
            <EmptyStateVector variant={filtered ? 'no-route-match' : 'no-parcels'} />
            <CardTitle>{filtered ? 'No users match your filters' : 'No users yet'}</CardTitle>
            <CardDescription>{filtered ? 'Try a different search or role.' : 'Accounts appear here once people register.'}</CardDescription>
            {filtered && (
              <Button type="button" variant="outline" className="tp-press mt-2" onClick={resetFilters}>
                Reset filters
              </Button>
            )}
          </div>
        ) : (
          <Table aria-label="User accounts" data-testid="admin-users-table" className="min-w-max">
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && users.length === 0
                ? [0, 1, 2, 3].map((i) => (
                    <TableRow key={i} aria-hidden="true">
                      <TableCell>
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="mt-2 h-3 w-48" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-16" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto h-8 w-36" />
                      </TableCell>
                    </TableRow>
                  ))
                : visible.map((u) => {
                    const suspended = u.status === 'SUSPENDED';
                    const isSelf = u.id === currentUserId;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="font-medium">{displayName(u)}</div>
                          <div className="text-xs text-text-muted">{u.email}</div>
                          {u.tenant_id && <div className="font-mono text-xs text-text-muted">Tenant {u.tenant_id}</div>}
                        </TableCell>
                        <TableCell>
                          <Badge variant="neutral">{u.role}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={suspended ? 'error' : 'success'}>{suspended ? 'Suspended' : 'Active'}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {isSelf ? (
                              <Badge variant="neutral" showDot={false} data-testid="admin-user-self-badge">
                                This is you
                              </Badge>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="touch:min-h-[44px]"
                                onClick={() => {
                                  setRowError(null);
                                  setRoleUser(u);
                                }}
                                aria-label={`Change role for ${u.email}`}
                                data-testid="admin-user-role-btn"
                              >
                                Change role
                              </Button>
                            )}
                            {suspended ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="touch:min-h-[44px]"
                                onClick={() => void reactivate(u)}
                                disabled={rowBusy === u.id}
                                aria-label={`Reactivate account ${u.email}`}
                                data-testid="admin-user-reactivate-btn"
                              >
                                {rowBusy === u.id ? <Busy label="Reactivating…" /> : 'Reactivate'}
                              </Button>
                            ) : (
                              !isSelf && (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  className="touch:min-h-[44px]"
                                  onClick={() => {
                                    setRowError(null);
                                    setSuspendUser(u);
                                  }}
                                  aria-label={`Suspend account ${u.email}`}
                                  data-testid="admin-user-suspend-btn"
                                >
                                  Suspend
                                </Button>
                              )
                            )}
                            {!isSelf && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="touch:min-h-[44px]"
                                onClick={() => {
                                  setRowError(null);
                                  setDeleteTarget(u);
                                }}
                                aria-label={`Delete account ${u.email}`}
                                data-testid="admin-user-delete-btn"
                              >
                                Delete
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
            </TableBody>
          </Table>
        )}

        {!loadError && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-text-muted">
            <span className="tabular-nums" data-testid="admin-users-summary">
              {`Showing ${(page - 1) * perPage + 1}–${(page - 1) * perPage + users.length} of ${total} ${roleFilter === 'ALL' ? '' : 'matching '}${total === 1 ? 'user' : 'users'} (Page ${page} of ${Math.max(Math.ceil(total / perPage), 1)})`}
              {query.trim() ? ` — ${visible.length} matching on this page` : ''}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Label htmlFor="users-per-page" className="text-xs">
                  Rows per page
                </Label>
                <Select
                  value={String(perPage)}
                  onValueChange={(v) => {
                    setPerPage(Number(v));
                    setPage(1);
                  }}
                >
                  <SelectTrigger id="users-per-page" className="w-24" data-testid="admin-users-per-page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PER_PAGE_CHOICES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="touch:min-h-[44px]" onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={loading || page <= 1} data-testid="admin-users-prev-btn">
                  <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" /> Previous
                </Button>
                <Button type="button" variant="outline" size="sm" className="touch:min-h-[44px]" onClick={() => setPage((p) => p + 1)} disabled={loading || page * perPage >= total} data-testid="admin-users-next-btn">
                  Next <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      {creating && (
        <CreateUserDialog
          token={token}
          onClose={() => setCreating(false)}
          onSaved={(message) => {
            setCreating(false);
            onNotice(message);
            onChanged();
            void load(true);
          }}
        />
      )}
      {roleUser && (
        <RoleDialog
          user={roleUser}
          token={token}
          onClose={() => setRoleUser(null)}
          onSaved={(updated) => {
            setUsers((prev) => prev.map((x) => (x.id === updated.id ? { ...x, role: updated.role, tenant_id: updated.tenant_id } : x)));
            setRoleUser(null);
            onNotice(
              updated.role === 'MERCHANT' && updated.tenant_id
                ? `Role for ${updated.email} is now MERCHANT (tenant ${updated.tenant_id}).`
                : `Role for ${updated.email} is now ${updated.role}.`,
            );
            onChanged();
          }}
        />
      )}
      {suspendUser && (
        <SuspendDialog
          user={suspendUser}
          token={token}
          onClose={() => setSuspendUser(null)}
          onSaved={() => {
            const u = suspendUser;
            setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, status: 'SUSPENDED' } : x)));
            setSuspendUser(null);
            onNotice(`Account ${u.email} is suspended.`);
            onChanged();
          }}
        />
      )}
      {deleteTarget && (
        <DeleteDialog
          user={deleteTarget}
          token={token}
          onClose={() => setDeleteTarget(null)}
          onSaved={() => {
            const u = deleteTarget;
            setUsers((prev) => prev.filter((x) => x.id !== u.id));
            setTotal((t) => Math.max(t - 1, 0));
            setDeleteTarget(null);
            onNotice(`Account ${u.email} has been deleted.`);
            onChanged();
          }}
        />
      )}
    </Card>
    </div>
  );
};

interface RoleDialogProps {
  user: User;
  token: string | null;
  onClose: () => void;
  onSaved: (updated: User) => void;
}

const RoleDialog: React.FC<RoleDialogProps> = ({ user, token, onClose, onSaved }) => {
  const [role, setRole] = useState<Role>(user.role);
  const [tenant, setTenant] = useState(user.tenant_id ?? '');
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (role === user.role && (role !== 'MERCHANT' || tenant.trim() === (user.tenant_id ?? ''))) {
      setError(new ApiError(0, 'NO_CHANGE', 'Nothing was changed, so there is nothing to save.'));
      return;
    }
    setSaving(true);
    try {
      const updated = await changeUserRole(token, user.id, role, role === 'MERCHANT' && tenant.trim() ? tenant.trim() : null);
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't change the role. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog title="Change role" description={`${displayName(user)} (${user.email})`} onClose={onClose} busy={saving} testId="admin-user-role-dialog">
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 px-5 py-5">
          {error && (
            <Banner tone="err" reference={error.correlationId}>
              {error.message}
            </Banner>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="role-select">New role</Label>
            <Select
              value={role}
              onValueChange={(v) => {
                setRole(v as Role);
                setTenantError(null);
              }}
              disabled={saving}
            >
              <SelectTrigger id="role-select" data-testid="admin-user-role-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r} — {ROLE_HELP[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {role === 'MERCHANT' && (
            <div className="grid gap-1.5">
              <Label htmlFor="role-tenant">Merchant tenant ID (optional)</Label>
              <Input
                id="role-tenant"
                className="font-mono"
                value={tenant}
                onChange={(e) => {
                  setTenant(e.target.value);
                  setTenantError(null);
                }}
                disabled={saving}
                placeholder="Auto-generated if blank"
                aria-invalid={Boolean(tenantError)}
                aria-describedby="role-tenant-note"
              />
              {tenantError ? (
                <FieldError id="role-tenant-note">{tenantError}</FieldError>
              ) : (
                <FieldHint id="role-tenant-note">Leave blank to auto-generate a new tenant ID, or enter an existing merchant&apos;s tenant ID to share access.</FieldHint>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} data-testid="admin-user-role-save-btn">
            {saving ? <Busy label="Saving…" /> : 'Save changes'}
          </Button>
        </DialogFooter>
      </form>
    </AdminDialog>
  );
};

const SuspendDialog: React.FC<{ user: User; token: string | null; onClose: () => void; onSaved: () => void }> = ({
  user,
  token,
  onClose,
  onSaved,
}) => {
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    setError(null);
    setSaving(true);
    try {
      await setUserStatus(token, user.id, 'SUSPENDED');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't suspend the account. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      title={`Suspend account ${user.email}`}
      description="This marks the account as suspended. You can reactivate it later from this list."
      onClose={onClose}
      busy={saving}
      testId="admin-user-suspend-dialog"
    >
      <div className="grid gap-4 px-5 py-5">
        {error && (
          <Banner tone="err" reference={error.correlationId}>
            {error.message}
          </Banner>
        )}
        <p className="text-sm text-text-muted">
          {displayName(user)} ({user.role})
        </p>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" data-autofocus onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="button" variant="destructive" onClick={() => void confirm()} disabled={saving} data-testid="admin-user-suspend-confirm-btn">
          {saving ? <Busy label="Suspending…" /> : 'Suspend account'}
        </Button>
      </DialogFooter>
    </AdminDialog>
  );
};

const DeleteDialog: React.FC<{ user: User; token: string | null; onClose: () => void; onSaved: () => void }> = ({
  user,
  token,
  onClose,
  onSaved,
}) => {
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    setError(null);
    setSaving(true);
    try {
      await deleteUser(token, user.id);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't delete the account. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      title={`Delete account ${user.email}`}
      description="This permanently deactivates the account and removes it from all directories and operational views."
      onClose={onClose}
      busy={saving}
      testId="admin-user-delete-dialog"
    >
      <div className="grid gap-4 px-5 py-5">
        {error && (
          <Banner tone="err" reference={error.correlationId}>
            {error.message}
          </Banner>
        )}
        <p className="text-sm text-text-muted">
          {displayName(user)} ({user.role})
        </p>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" data-autofocus onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="button" variant="destructive" onClick={() => void confirm()} disabled={saving} data-testid="admin-user-delete-confirm-btn">
          {saving ? <Busy label="Deleting…" /> : 'Delete account'}
        </Button>
      </DialogFooter>
    </AdminDialog>
  );
};

const CREATE_VEHICLES: { value: VehicleType; label: string }[] = [
  { value: 'MOTORCYCLE', label: 'Motorcycle' },
  { value: 'VAN', label: 'Van' },
  { value: 'TRUCK', label: 'Truck' },
];
const STAFF_ROLES: Role[] = ['DISPATCHER', 'COURIER'];
const E164_PHONE = /^\+[1-9]\d{6,14}$/;

const CreateUserDialog: React.FC<{
  token: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}> = ({ token, onClose, onSaved }) => {
  const [role, setRole] = useState<Role>('DISPATCHER');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [vehicleType, setVehicleType] = useState<VehicleType>('MOTORCYCLE');
  const [maxCapacity, setMaxCapacity] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [banner, setBanner] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (role !== 'COURIER' || zones.length > 0) return;
    listZoneOptions().then(setZones).catch(() => setZones([]));
  }, [role, zones.length]);

  const validate = (): Record<string, string | undefined> => {
    const e: Record<string, string | undefined> = {};
    if (!displayName.trim()) e.displayName = 'Enter a full name.';
    if (!email.trim() || !email.includes('@')) e.email = 'Enter a valid email address.';
    if (phone.trim() && !E164_PHONE.test(phone.trim())) e.phone = 'Use international format, e.g. +94771234567.';
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      e.password = 'Use at least 8 characters with a letter and a number.';
    }
    if (role === 'COURIER') {
      if (maxCapacity.trim() !== '') {
        const n = Number(maxCapacity);
        if (!Number.isInteger(n) || n < 1 || n > 200) e.maxCapacity = 'Enter a whole number from 1 to 200, or leave blank.';
      }
      if (!zoneId) e.zoneId = 'Choose a starting zone.';
    }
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
      if (role === 'COURIER') {
        const saved = await onboardCourier(token, {
          display_name: displayName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim() || undefined,
          vehicle_type: vehicleType,
          max_capacity: maxCapacity.trim() === '' ? 0 : Number(maxCapacity),
          current_zone_id: zoneId,
        });
        onSaved(`Courier ${saved.employee_code} (${email.trim()}) created and ready for dispatch.`);
      } else {
        const created = await createUser(token, {
          display_name: displayName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim() || undefined,
          role,
        });
        onSaved(`Account ${created.email} created with role ${created.role}.`);
      }
    } catch (err) {
      const api = err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't create the account. Try again.");
      setBanner(api);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminDialog
      title="Add staff"
      description="Create a Dispatcher or Courier account directly."
      onClose={onClose}
      busy={saving}
      testId="admin-user-create-dialog"
    >
      <form onSubmit={submit} noValidate>
        <div className="grid max-h-96 gap-4 overflow-y-auto px-5 py-5">
          {banner && (
            <Banner tone="err" reference={banner.correlationId}>
              {banner.message}
              {banner.details.length > 0 && (
                <ul className="mt-1 list-disc pl-4 text-xs">
                  {banner.details.map((d, i) => (
                    <li key={i}>
                      {d.field ? `${d.field}: ` : ''}
                      {d.issue}
                    </li>
                  ))}
                </ul>
              )}
            </Banner>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="create-role">Role</Label>
            <Select value={role} onValueChange={(v) => { setRole(v as Role); setErrors({}); }} disabled={saving}>
              <SelectTrigger id="create-role" data-testid="admin-user-create-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAFF_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r} — {ROLE_HELP[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="create-name">Full name</Label>
              <Input
                id="create-name"
                data-testid="admin-user-create-name"
                value={displayName}
                onChange={(e) => { setDisplayName(e.target.value); setErrors((x) => ({ ...x, displayName: undefined })); }}
                disabled={saving}
                placeholder="Nimal Perera"
                aria-invalid={Boolean(errors.displayName)}
                aria-describedby={errors.displayName ? 'create-name-error' : undefined}
              />
              {errors.displayName && <FieldError id="create-name-error">{errors.displayName}</FieldError>}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="create-email">Email</Label>
              <Input
                id="create-email"
                data-testid="admin-user-create-email"
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined })); }}
                disabled={saving}
                placeholder="nimal@swiftdrop.local"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'create-email-error' : undefined}
              />
              {errors.email && <FieldError id="create-email-error">{errors.email}</FieldError>}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="create-phone">Phone (optional)</Label>
              <Input
                id="create-phone"
                data-testid="admin-user-create-phone"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setErrors((x) => ({ ...x, phone: undefined })); }}
                disabled={saving}
                placeholder="+94771234567"
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'create-phone-error' : undefined}
              />
              {errors.phone && <FieldError id="create-phone-error">{errors.phone}</FieldError>}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="create-password">Temporary password</Label>
              <Input
                id="create-password"
                data-testid="admin-user-create-password"
                type="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }}
                disabled={saving}
                placeholder="Min 8 chars, letter + digit"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'create-password-error' : undefined}
              />
              {errors.password && <FieldError id="create-password-error">{errors.password}</FieldError>}
            </div>
          </div>

          {role === 'COURIER' && (
            <div className="grid gap-4 rounded-md border border-border bg-surface-subtle p-4 sm:grid-cols-2">
              <div className="grid content-start gap-1.5">
                <Label htmlFor="create-vehicle">Vehicle</Label>
                <Select value={vehicleType} onValueChange={(v) => setVehicleType(v as VehicleType)} disabled={saving}>
                  <SelectTrigger id="create-vehicle" data-testid="admin-user-create-vehicle">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CREATE_VEHICLES.map((v) => (
                      <SelectItem key={v.value} value={v.value}>
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid content-start gap-1.5">
                <Label htmlFor="create-capacity">Capacity (optional)</Label>
                <Input
                  id="create-capacity"
                  className="font-mono tabular-nums"
                  inputMode="numeric"
                  value={maxCapacity}
                  onChange={(e) => { setMaxCapacity(e.target.value); setErrors((x) => ({ ...x, maxCapacity: undefined })); }}
                  disabled={saving}
                  placeholder="Vehicle default"
                  aria-invalid={Boolean(errors.maxCapacity)}
                  aria-describedby={errors.maxCapacity ? 'create-cap-error' : undefined}
                />
                {errors.maxCapacity && <FieldError id="create-cap-error">{errors.maxCapacity}</FieldError>}
              </div>
              <div className="grid content-start gap-1.5">
                <Label htmlFor="create-zone">Starting zone</Label>
                <Select value={zoneId} onValueChange={(v) => { setZoneId(v); setErrors((x) => ({ ...x, zoneId: undefined })); }} disabled={saving}>
                  <SelectTrigger id="create-zone" data-testid="admin-user-create-zone" aria-invalid={Boolean(errors.zoneId)} aria-describedby={errors.zoneId ? 'create-zone-error' : undefined}>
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
                {errors.zoneId && <FieldError id="create-zone-error">{errors.zoneId}</FieldError>}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} data-testid="admin-user-create-save-btn">
            {saving ? <Busy label="Creating…" /> : 'Create account'}
          </Button>
        </DialogFooter>
      </form>
    </AdminDialog>
  );
};
