import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  MapPin,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Webhook,
} from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent } from '@/shared/components/ui/card';
import {
  RouteHeroGraphic,
  SwiftDropLogoMark,
  type RouteProgressStage,
} from '@/shared/components/vectors/TransitVectors';
import { TransitNetworkCanvas } from '@/shared/components/vectors/TransitNetworkCanvas';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Upfront tariff quote',
    body: 'Calculate exact LKR delivery fees before booking, locked for 15 minutes.',
  },
  {
    step: '02',
    title: 'Zone-matched dispatch',
    body: 'Couriers with live route capacity are assigned and streamed in real time.',
  },
  {
    step: '03',
    title: 'Verified doorstep proof',
    body: 'Photo or touch-signature proof recorded on every successful delivery.',
  },
];

const HUBS = [
  { code: 'WST', name: 'Western Hub (Colombo)', cadence: '3 dispatches daily' },
  { code: 'CTR', name: 'Central Hub (Kandy)', cadence: '2 dispatches daily' },
  { code: 'STH', name: 'Southern Hub (Galle)', cadence: '2 dispatches daily' },
  { code: 'EXP', name: 'Express Inter-Hub', cadence: 'Next-day transit' },
];

const STAGE_OPTIONS: {
  id: RouteProgressStage;
  label: string;
  eta: string;
  badgeVariant: 'neutral' | 'active' | 'success';
}[] = [
  { id: 'booked', label: 'Booked', eta: 'Pickup at 14:00', badgeVariant: 'neutral' },
  { id: 'in_transit', label: 'In transit', eta: 'Central Sort at 18:45', badgeVariant: 'active' },
  { id: 'out_for_delivery', label: 'Out for delivery', eta: 'ETA today at 15:30', badgeVariant: 'active' },
  { id: 'delivered', label: 'Delivered', eta: 'Signed by K. Silva', badgeVariant: 'success' },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [trackingNumber, setTrackingNumber] = useState('');
  const [previewStage, setPreviewStage] = useState<RouteProgressStage>('out_for_delivery');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') === 'dark';
    }
    return false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
  }, [isDark]);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackingNumber.trim().toUpperCase();
    navigate(trimmed ? `/track/${encodeURIComponent(trimmed)}` : '/track');
  };

  const activeStageMeta = STAGE_OPTIONS.find((s) => s.id === previewStage) ?? STAGE_OPTIONS[2];

  return (
    <div data-role="PUBLIC" className="min-h-screen bg-canvas text-text transition-colors duration-150">
      {/* Minimalist Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-text"
            aria-label="SwiftDrop home"
          >
            <SwiftDropLogoMark />
            <span>SwiftDrop</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-medium text-text-muted md:flex">
            <Link to="/track" className="transition-colors hover:text-text">
              Track
            </Link>
            <Link to="/portal/book" className="transition-colors hover:text-text">
              Book
            </Link>
            <a href="#merchants" className="transition-colors hover:text-text">
              Merchants
            </a>
            <a href="#coverage" className="transition-colors hover:text-text">
              Coverage
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="tp-press"
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </Button>
            <Link
              to="/auth/login"
              className="hidden text-sm font-medium text-text-muted transition-colors hover:text-text sm:inline-block"
            >
              Sign in
            </Link>
            <Button asChild size="sm" className="h-9 px-4 tp-press">
              <Link to="/portal/book">Book a pickup</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Centered Minimalist Hero with 5-Layer HCI-Validated Transit Canvas */}
        <section className="relative overflow-hidden border-b border-border">
          <div className="absolute inset-0 overflow-hidden">
            <TransitNetworkCanvas className="h-full w-full" />
          </div>

          <div className="relative mx-auto max-w-5xl px-4 pb-16 pt-14 sm:px-8 sm:pt-20 lg:pb-20">
            {/* Centered Copy & Tracking Action */}
            <div className="mx-auto max-w-2xl space-y-6 text-center tp-fade-up">
              <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-text sm:text-5xl lg:text-6xl">
                Precision parcel delivery, tracked to the door
              </h1>

              <p className="mx-auto max-w-xl text-base leading-relaxed text-text-muted sm:text-lg">
                Quote transparent rates upfront, schedule doorstep pickup, and follow every milestone live.
              </p>

              <form
                onSubmit={handleTrackSubmit}
                role="search"
                aria-label="Track a parcel"
                className="mx-auto max-w-xl rounded-md border border-border-strong bg-surface p-1.5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-subtle"
                      aria-hidden="true"
                    />
                    <Input
                      id="landing-tracking"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="Enter tracking ID (SD-20261203-00412)"
                      aria-label="Tracking number"
                      autoComplete="off"
                      className="h-11 border-0 bg-transparent pl-9 font-mono text-sm shadow-none"
                    />
                  </div>
                  <Button type="submit" size="lg" className="h-11 gap-2 px-5 tp-press">
                    <span>Track parcel</span>
                    <ArrowRight size={15} />
                  </Button>
                </div>
              </form>

              <div className="flex justify-center pt-1">
                <Button asChild variant="outline" className="tp-press">
                  <Link to="/portal/book">Book a pickup</Link>
                </Button>
              </div>
            </div>

            {/* Centered Embedded Product & Photography Showcase */}
            <Card className="mx-auto mt-12 max-w-5xl overflow-hidden border-border bg-surface tp-fade-up">
              <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
                {/* Embedded Real Delivery Photography */}
                <div className="relative min-h-64 bg-surface-subtle lg:min-h-80">
                  <img
                    src="/customer-parcel-hero.jpg"
                    alt="SwiftDrop parcel prepared for doorstep delivery"
                    className="h-full w-full object-cover"
                  />
                </div>

                {/* Live Interactive Telemetry Panel */}
                <div className="flex flex-col justify-between gap-4 border-t border-border p-5 lg:border-l lg:border-t-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-text">
                        SD-20261203-00412
                      </span>
                      <Badge variant={activeStageMeta.badgeVariant}>{activeStageMeta.label}</Badge>
                    </div>
                    <span className="font-mono text-xs text-text-muted tabular-nums">
                      {activeStageMeta.eta}
                    </span>
                  </div>

                  <div className="rounded-sm border border-border bg-canvas p-2.5">
                    <RouteHeroGraphic stage={previewStage} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-text-muted">Live milestone</span>
                    <div className="flex flex-wrap gap-1">
                      {STAGE_OPTIONS.map((opt) => (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={previewStage === opt.id ? 'default' : 'ghost'}
                          className="h-7 px-2.5 text-xs tp-press"
                          onClick={() => setPreviewStage(opt.id)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </section>

        {/* Minimalist Centered Workflow Rail */}
        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-8">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              Three steps from pickup to verified proof
            </h2>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item, idx) => (
              <div
                key={item.step}
                className={
                  idx === 0
                    ? 'space-y-2.5 border-t-2 border-primary pt-5'
                    : 'space-y-2.5 border-t border-border pt-5'
                }
              >
                <span className="inline-block font-mono text-xs font-medium text-primary">
                  {item.step}
                </span>
                <h3 className="font-display text-lg font-semibold text-text">{item.title}</h3>
                <p className="text-sm leading-relaxed text-text-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Centered Dual Showcase with Embedded Fulfillment Photography */}
        <section className="mx-auto max-w-5xl px-4 pb-20 sm:px-8">
          <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <Card
              id="merchants"
              className="overflow-hidden border-chrome-line bg-chrome text-chrome-foreground"
            >
              <div className="h-44 w-full overflow-hidden border-b border-chrome-line">
                <img
                  src="/merchant-fulfillment-hero.jpg"
                  alt="Merchant parcel fulfillment and batch dispatch workflow"
                  className="h-full w-full object-cover"
                />
              </div>
              <CardContent className="space-y-4 p-6">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-chrome-accent">
                  <Code2 size={15} />
                  <span>Merchant platform</span>
                </div>
                <h2 className="font-display text-2xl font-semibold tracking-tight">
                  Built for shops and developer teams
                </h2>
                <ul className="space-y-2 text-sm text-chrome-muted">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-chrome-accent" />
                    <span>CSV and JSON batch import with pre-commit row validation.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0 text-chrome-accent" />
                    <span>Scoped API keys with reveal-once creation and rotation.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Webhook size={16} className="mt-0.5 shrink-0 text-chrome-accent" />
                    <span>Signed HMAC-SHA256 webhooks with live delivery logs.</span>
                  </li>
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-chrome-line pt-4">
                  <span className="font-mono text-xs text-chrome-muted">
                    POST /api/v1/merchants/orders
                  </span>
                  <Button asChild size="sm" variant="secondary" className="tp-press">
                    <Link to="/portal/merchants/apply">Apply as a merchant</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card id="coverage" className="overflow-hidden border-border bg-surface">
              <div className="h-44 w-full overflow-hidden border-b border-border">
                <img
                  src="/feature-courier-fleet.jpg"
                  alt="SwiftDrop courier fleet operating across regional delivery hubs"
                  className="h-full w-full object-cover"
                />
              </div>
              <CardContent className="flex flex-col justify-between gap-5 p-6">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-primary">
                    <MapPin size={15} />
                    <span>Dispatch hubs</span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-text">
                    Island-wide routing
                  </h2>
                  <div className="divide-y divide-border-subtle border-y border-border-subtle">
                    {HUBS.map((hub) => (
                      <div
                        key={hub.code}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex w-10 justify-center rounded-xs bg-surface-subtle py-0.5 font-mono text-xs font-medium text-text">
                            {hub.code}
                          </span>
                          <span className="font-medium text-text">{hub.name}</span>
                        </div>
                        <span className="font-mono text-xs text-text-muted tabular-nums">
                          {hub.cadence}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <Button asChild variant="outline" className="w-full tp-press">
                  <Link to="/portal/book">Check zone and calculate fee</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      {/* Minimalist Centered Footer */}
      <footer className="border-t border-border bg-surface py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 text-sm text-text-muted sm:px-8">
          <div className="flex items-center gap-2.5">
            <SwiftDropLogoMark className="size-7" />
            <span className="font-display font-semibold text-text">SwiftDrop</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/track" className="hover:text-text">
              Track
            </Link>
            <Link to="/portal/book" className="hover:text-text">
              Book
            </Link>
            <Link to="/auth/login" className="hover:text-text">
              Sign in
            </Link>
            <Link to="/auth/register" className="hover:text-text">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
