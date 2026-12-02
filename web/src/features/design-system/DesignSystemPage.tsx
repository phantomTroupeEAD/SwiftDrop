import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Moon,
  Package,
  RefreshCw,
  Send,
  Sun,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { Switch } from '@/shared/components/ui/switch';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/shared/components/ui/accordion';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Avatar, AvatarFallback } from '@/shared/components/ui/avatar';
import { Separator } from '@/shared/components/ui/separator';
import {
  EmptyStateVector,
  RouteHeroGraphic,
  SwiftDropLogoMark,
  type RouteProgressStage,
} from '@/shared/components/vectors/TransitVectors';

type RoleScope = 'PUBLIC' | 'CUSTOMER' | 'MERCHANT' | 'DISPATCHER' | 'COURIER' | 'ADMIN';

const ROLES: { id: RoleScope; label: string; accentName: string }[] = [
  { id: 'PUBLIC', label: 'Public', accentName: 'Electric Cobalt' },
  { id: 'CUSTOMER', label: 'Customer', accentName: 'Electric Cobalt' },
  { id: 'MERCHANT', label: 'Merchant', accentName: 'Deep Indigo' },
  { id: 'DISPATCHER', label: 'Dispatcher', accentName: 'Telemetry Cyan' },
  { id: 'COURIER', label: 'Courier', accentName: 'Safety Amber-Orange' },
  { id: 'ADMIN', label: 'Admin', accentName: 'Graphite Ink' },
];

const ROUTE_STAGES: { id: RouteProgressStage; label: string }[] = [
  { id: 'booked', label: 'Booked' },
  { id: 'in_transit', label: 'In transit' },
  { id: 'out_for_delivery', label: 'Out for delivery' },
  { id: 'delivered', label: 'Delivered' },
];

export const DesignSystemPage: React.FC = () => {
  const [currentRole, setCurrentRole] = useState<RoleScope>('PUBLIC');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') === 'dark';
    }
    return false;
  });
  const [routeStage, setRouteStage] = useState<RouteProgressStage>('out_for_delivery');
  const [switchChecked, setSwitchChecked] = useState(true);
  const [checkboxChecked, setCheckboxChecked] = useState(true);
  const [copiedId, setCopiedId] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedRow, setSelectedRow] = useState<string>('SD-20261203-00412');
  const [tableState, setTableState] = useState<'populated' | 'loading' | 'empty'>('populated');

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.setAttribute('data-role', currentRole);
  }, [currentRole]);

  const handleCopyDemo = () => {
    setCopiedId(true);
    toast.success('Copied SD-20261203-00412 to clipboard');
    window.setTimeout(() => setCopiedId(false), 1200);
  };

  const handleOptimisticSave = () => {
    setIsSaving(true);
    window.setTimeout(() => {
      setIsSaving(false);
      toast.success('Dispatch rule updated');
    }, 600);
  };

  const activeRoleMeta = ROLES.find((r) => r.id === currentRole) ?? ROLES[0];

  return (
    <TooltipProvider>
      <Toaster position="bottom-right" />
      <div
        data-role={currentRole}
        className="min-h-screen bg-canvas text-text transition-colors duration-200"
      >
        {/* Sticky Studio Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-8">
            <div className="flex items-center gap-3">
              <SwiftDropLogoMark />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-semibold tracking-tight text-text">
                    SwiftDrop Design System
                  </span>
                  <Badge variant="active" showDot={false}>
                    Transit Precision v2.0
                  </Badge>
                </div>
                <p className="text-xs text-text-muted">
                  Active scope: <span className="font-mono text-text">{currentRole}</span> · Accent:{' '}
                  {activeRoleMeta.accentName}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-sm border border-border bg-surface-subtle p-1">
                {ROLES.map((role) => (
                  <Button
                    key={role.id}
                    type="button"
                    size="sm"
                    variant={currentRole === role.id ? 'default' : 'ghost'}
                    className="h-8 px-2.5 text-xs tp-press"
                    onClick={() => setCurrentRole(role.id)}
                  >
                    {role.label}
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 tp-press"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {isDark ? <Sun size={15} /> : <Moon size={15} />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </Button>

              <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 tp-press">
                <Link to="/">
                  <span>View landing page</span>
                  <ArrowUpRight size={14} />
                </Link>
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-8">
          {/* Studio Intro */}
          <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div className="space-y-3">
              <h1 className="font-display text-3xl font-semibold tracking-tight text-text sm:text-4xl">
                Transit Precision system parity studio
              </h1>
              <p className="max-w-2xl text-base text-text-muted">
                Live token, vector, motion, and component-state verification built directly from{' '}
                <span className="font-mono text-sm text-text">design.md</span>. Switch roles or
                toggle dark mode above to inspect every surface, contrast ratio, and micro-interaction.
              </p>
            </div>
            <Card className="bg-chrome text-chrome-foreground border-chrome-line">
              <CardContent className="flex items-center justify-between gap-4 p-5">
                <div className="space-y-1">
                  <p className="text-xs text-chrome-muted">Sample parcel telemetry</p>
                  <p className="font-mono text-lg font-medium tabular-nums">SD-20261203-00412</p>
                  <p className="text-xs text-chrome-muted">Colombo Hub → Kandy Dropoff · 1.4 kg</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="gap-1.5 tp-press"
                  onClick={handleCopyDemo}
                >
                  {copiedId ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                </Button>
              </CardContent>
            </Card>
          </section>

          <Tabs defaultValue="foundations" className="space-y-6">
            <TabsList className="grid w-full max-w-2xl grid-cols-4">
              <TabsTrigger value="foundations">Foundations</TabsTrigger>
              <TabsTrigger value="vectors">Vectors & motion</TabsTrigger>
              <TabsTrigger value="components">Components & states</TabsTrigger>
              <TabsTrigger value="hci">HCI & accessibility</TabsTrigger>
            </TabsList>

            {/* TAB 1: FOUNDATIONS */}
            <TabsContent value="foundations" className="space-y-8 tp-fade-up">
              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Surface & neutral hierarchy</CardTitle>
                    <CardDescription>
                      Depth via 1px hairline borders and tonal steps—never blurred drop-shadow clutter.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-sm border border-border bg-canvas p-3">
                      <p className="text-xs font-medium text-text">Canvas</p>
                      <p className="font-mono text-xs text-text-muted">bg-canvas</p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface p-3">
                      <p className="text-xs font-medium text-text">Surface</p>
                      <p className="font-mono text-xs text-text-muted">bg-surface</p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-subtle p-3">
                      <p className="text-xs font-medium text-text">Surface subtle</p>
                      <p className="font-mono text-xs text-text-muted">bg-surface-subtle</p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-active p-3">
                      <p className="text-xs font-medium text-text">Surface active</p>
                      <p className="font-mono text-xs text-text-muted">bg-surface-active</p>
                    </div>
                    <div className="rounded-sm border border-chrome-line bg-chrome p-3 text-chrome-foreground sm:col-span-2">
                      <p className="text-xs font-medium">Chrome (ops sidebar & telemetry blocks)</p>
                      <p className="font-mono text-xs text-chrome-muted">bg-chrome</p>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Role accent & semantic status tokens</CardTitle>
                    <CardDescription>
                      Active role accent cascades via <span className="font-mono">[data-role]</span>.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between rounded-sm border border-border bg-primary-tint p-3">
                      <div>
                        <p className="text-sm font-medium text-text">
                          {activeRoleMeta.label} primary signal
                        </p>
                        <p className="text-xs text-text-muted">{activeRoleMeta.accentName}</p>
                      </div>
                      <span className="inline-flex h-8 w-16 items-center justify-center rounded-sm bg-primary font-mono text-xs font-medium text-primary-foreground">
                        Action
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex items-center gap-2 rounded-sm border border-status-info-border bg-status-info-bg px-3 py-2 text-xs font-medium text-status-info-ink">
                        <UserCheck size={14} />
                        <span>Assigned / Info</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-sm border border-status-success-border bg-status-success-bg px-3 py-2 text-xs font-medium text-status-success-ink">
                        <CheckCircle2 size={14} />
                        <span>Delivered / Success</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-sm border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning-ink">
                        <AlertTriangle size={14} />
                        <span>Attempt failed / Warn</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-sm border border-status-error-border bg-status-error-bg px-3 py-2 text-xs font-medium text-status-error-ink">
                        <XCircle size={14} />
                        <span>Cancelled / Error</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Typography scale & tabular figures</CardTitle>
                  <CardDescription>
                    Space Grotesk for display, Inter for UI/body, JetBrains Mono for tracking codes & currency.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1 border-b border-border-subtle pb-4">
                    <p className="text-xs text-text-muted">Display XL · Space Grotesk SemiBold</p>
                    <p className="font-display text-4xl font-semibold tracking-tight text-text">
                      Precision parcel logistics
                    </p>
                  </div>
                  <div className="space-y-1 border-b border-border-subtle pb-4">
                    <p className="text-xs text-text-muted">Body MD · Inter Regular (16px / 1.5)</p>
                    <p className="text-base text-text">
                      Every shipment update commits atomically to PostgreSQL and streams live via SSE.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-text-muted">Mono Data · JetBrains Mono tabular-nums</p>
                      <p className="font-mono text-sm font-medium tabular-nums text-text">
                        SD-20261203-00412 · LKR 1,450.00 · 6.9271° N, 79.8612° E
                      </p>
                    </div>
                    <Badge variant="neutral" showDot={false}>
                      Sentence case labels
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 2: VECTORS & MOTION */}
            <TabsContent value="vectors" className="space-y-8 tp-fade-up">
              <Card>
                <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle>Interactive route vector & live radar</CardTitle>
                    <CardDescription>
                      GPU-only SVG dash & radar ring animations. Switch stages to preview state transitions.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ROUTE_STAGES.map((st) => (
                      <Button
                        key={st.id}
                        type="button"
                        size="sm"
                        variant={routeStage === st.id ? 'default' : 'outline'}
                        className="tp-press"
                        onClick={() => setRouteStage(st.id)}
                      >
                        {st.label}
                      </Button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border border-border bg-surface-subtle p-4">
                    <RouteHeroGraphic stage={routeStage} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Empty-state geometric vectors</CardTitle>
                  <CardDescription>
                    Unified 1.5px stroke SVG illustrations for zero-data, filtered-empty, and zero-exception views.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-4 text-center">
                    <EmptyStateVector variant="no-parcels" />
                    <p className="text-sm font-medium text-text">No active parcels</p>
                    <p className="text-xs text-text-muted">Customer & Merchant zero-data</p>
                  </div>
                  <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-4 text-center">
                    <EmptyStateVector variant="no-webhooks" />
                    <p className="text-sm font-medium text-text">No webhooks configured</p>
                    <p className="text-xs text-text-muted">Merchant integration prompt</p>
                  </div>
                  <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-4 text-center">
                    <EmptyStateVector variant="no-route-match" />
                    <p className="text-sm font-medium text-text">No matching waybills</p>
                    <p className="text-xs text-text-muted">Filtered search empty state</p>
                  </div>
                  <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface p-4 text-center">
                    <EmptyStateVector variant="no-failed-deliveries" />
                    <p className="text-sm font-medium text-text">Zero failed deliveries</p>
                    <p className="text-xs text-text-muted">Positive Ops queue state</p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 3: COMPONENTS & STATES */}
            <TabsContent value="components" className="space-y-8 tp-fade-up">
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Buttons & micro-feedback states</CardTitle>
                    <CardDescription>
                      ≤100ms tactile press (<span className="font-mono">scale(0.98)</span>), pending lock, and disabled clarity.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-3">
                    <Button className="tp-press">Primary action</Button>
                    <Button variant="secondary" className="tp-press">Secondary</Button>
                    <Button variant="outline" className="tp-press">Outline</Button>
                    <Button variant="ghost" className="tp-press">Ghost</Button>
                    <Button variant="destructive" className="tp-press">Revoke key</Button>
                    <Button disabled>Disabled</Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving}
                      onClick={handleOptimisticSave}
                      className="gap-2 tp-press"
                    >
                      {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                      <span>{isSaving ? 'Saving…' : 'Optimistic save'}</span>
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Form controls & validation states</CardTitle>
                    <CardDescription>
                      3:1 border contrast, clear error linkage, and mono formatting for codes.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="ds-tracking">Tracking ID (mono)</Label>
                        <Input
                          id="ds-tracking"
                          defaultValue="SD-20261203-00412"
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="ds-zone">Delivery zone</Label>
                        <Select defaultValue="colombo">
                          <SelectTrigger id="ds-zone">
                            <SelectValue placeholder="Select zone" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectLabel>Active zones</SelectLabel>
                              <SelectItem value="colombo">Western — Colombo</SelectItem>
                              <SelectItem value="kandy">Central — Kandy</SelectItem>
                              <SelectItem value="galle">Southern — Galle</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ds-error">Validation error state</Label>
                      <Input
                        id="ds-error"
                        defaultValue="INVALID-POSTAL"
                        aria-invalid="true"
                        className="border-status-error-ink font-mono"
                      />
                      <p role="alert" className="text-xs text-status-error-ink">
                        Postal code does not match any active delivery zone.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-6 pt-1">
                      <div className="flex items-center gap-2">
                        <Switch
                          id="ds-sse"
                          checked={switchChecked}
                          onCheckedChange={setSwitchChecked}
                        />
                        <Label htmlFor="ds-sse">Live SSE updates</Label>
                      </div>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="ds-pod"
                          checked={checkboxChecked}
                          onCheckedChange={(v) => setCheckboxChecked(Boolean(v))}
                        />
                        <Label htmlFor="ds-pod">Require POD photo</Label>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Data Table with State Switcher */}
              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle>Operational data table states</CardTitle>
                    <CardDescription>
                      Click any row to inspect selection state, or toggle loading / empty states.
                    </CardDescription>
                  </div>
                  <div className="flex gap-1.5">
                    {(['populated', 'loading', 'empty'] as const).map((st) => (
                      <Button
                        key={st}
                        type="button"
                        size="sm"
                        variant={tableState === st ? 'default' : 'outline'}
                        onClick={() => setTableState(st)}
                      >
                        {st === 'populated' ? 'Populated' : st === 'loading' ? 'Loading' : 'Empty'}
                      </Button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent>
                  {tableState === 'loading' && (
                    <div className="space-y-2.5" aria-label="Loading parcels">
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  )}

                  {tableState === 'empty' && (
                    <div className="flex flex-col items-center gap-3 py-8 text-center">
                      <EmptyStateVector variant="no-parcels" />
                      <div className="space-y-1">
                        <p className="text-base font-medium text-text">No shipments in queue</p>
                        <p className="text-sm text-text-muted">
                          Book a parcel or import merchant orders to begin tracking.
                        </p>
                      </div>
                      <Button size="sm" onClick={() => setTableState('populated')}>
                        Load sample rows
                      </Button>
                    </div>
                  )}

                  {tableState === 'populated' && (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tracking ID</TableHead>
                          <TableHead>Route</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Fee (LKR)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[
                          {
                            id: 'SD-20261203-00412',
                            route: 'Colombo → Kandy',
                            status: 'Out for delivery',
                            variant: 'active' as const,
                            fee: '1,450.00',
                          },
                          {
                            id: 'SD-20261203-00409',
                            route: 'Galle → Matara',
                            status: 'Delivered',
                            variant: 'success' as const,
                            fee: '950.00',
                          },
                          {
                            id: 'SD-20261203-00398',
                            route: 'Negombo → Colombo',
                            status: 'Attempt failed',
                            variant: 'warning' as const,
                            fee: '1,100.00',
                          },
                        ].map((row) => {
                          const isSelected = selectedRow === row.id;
                          return (
                            <TableRow
                              key={row.id}
                              onClick={() => setSelectedRow(row.id)}
                              className={
                                isSelected
                                  ? 'cursor-pointer bg-primary-tint'
                                  : 'cursor-pointer hover:bg-surface-subtle'
                              }
                            >
                              <TableCell className="font-mono text-xs font-medium">
                                {row.id}
                              </TableCell>
                              <TableCell className="text-sm text-text-muted">{row.route}</TableCell>
                              <TableCell>
                                <Badge variant={row.variant}>{row.status}</Badge>
                              </TableCell>
                              <TableCell className="text-right font-mono text-sm tabular-nums">
                                {row.fee}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              {/* Overlays & Interactive Menus */}
              <Card>
                <CardHeader>
                  <CardTitle>Overlays, dialogs & feedback</CardTitle>
                  <CardDescription>
                    Focus-trapped dialogs, anchored popovers, dropdowns, and sonner toast notifications.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-3">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="tp-press">Open confirmation dialog</Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Cancel parcel SD-20261203-00412?</DialogTitle>
                        <DialogDescription>
                          This action transitions the parcel aggregate to CANCELLED and emits an outbox event.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Keep parcel</Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button
                            variant="destructive"
                            onClick={() => toast.error('Parcel cancelled (demo)')}
                          >
                            Confirm cancel
                          </Button>
                        </DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="tp-press">Inspect SSE status</Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-status-success-ink" />
                        <p className="text-sm font-medium text-text">Telemetry stream connected</p>
                      </div>
                      <p className="text-xs text-text-muted">
                        15s heartbeat active. Last milestone received 4s ago.
                      </p>
                    </PopoverContent>
                  </Popover>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="tp-press">Quick actions</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuLabel>Parcel actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleCopyDemo}>
                        <Copy className="mr-2 size-4" />
                        Copy tracking ID
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toast.info('Opening route map')}>
                        <Truck className="mr-2 size-4" />
                        View route telemetry
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toast.success('Refreshing status')}>
                        <RefreshCw className="mr-2 size-4" />
                        Sync latest
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          toast('Courier assigned', {
                            description: 'Kasun Perera · Western Hub',
                            action: { label: 'Undo', onClick: () => toast.info('Reverted') },
                          })
                        }
                      >
                        Trigger undo toast
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Demonstrates Shneiderman reversible action toast</TooltipContent>
                  </Tooltip>
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 4: HCI & ACCESSIBILITY */}
            <TabsContent value="hci" className="space-y-6 tp-fade-up">
              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Keyboard & focus-visible verification</CardTitle>
                    <CardDescription>
                      Press <span className="font-mono text-text">Tab</span> to verify 0ms dual-ring focus indicators.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-3">
                      <Avatar>
                        <AvatarFallback>KP</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="text-sm font-medium text-text">Kasun Perera (Courier)</p>
                        <p className="text-xs text-text-muted">Active load: 4 / 10 parcels</p>
                      </div>
                    </div>
                    <Separator />
                    <Accordion type="single" collapsible>
                      <AccordionItem value="fitts">
                        <AccordionTrigger>Fitts’s Law & Courier thumb zone</AccordionTrigger>
                        <AccordionContent className="text-sm text-text-muted">
                          Primary field actions are 48–56px tall and anchored to the bottom 30% of mobile viewports for one-handed operation.
                        </AccordionContent>
                      </AccordionItem>
                      <AccordionItem value="hick">
                        <AccordionTrigger>Hick’s Law & Management by Exception</AccordionTrigger>
                        <AccordionContent className="text-sm text-text-muted">
                          Ops queues prioritize failed deliveries and unassigned SLA-risk parcels above healthy in-transit rows.
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </CardContent>
                  <CardFooter className="border-t border-border pt-4">
                    <div className="flex w-full items-center justify-between text-xs text-text-muted">
                      <span>WCAG 2.2 AA/AAA target</span>
                      <span className="font-mono text-text">4.5:1 / 7:1</span>
                    </div>
                  </CardFooter>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Textarea & notes input</CardTitle>
                    <CardDescription>
                      Used for handling instructions and failure reason notes.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Label htmlFor="ds-notes">Delivery instructions</Label>
                    <Textarea
                      id="ds-notes"
                      placeholder="Gate code, reception desk, or safe-drop instructions"
                      rows={4}
                    />
                    <div className="flex items-center justify-between text-xs text-text-muted">
                      <span className="flex items-center gap-1.5">
                        <Package size={14} />
                        Sanitized on public tracking
                      </span>
                      <span className="font-mono">Max 500 chars</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </TooltipProvider>
  );
};
