import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  Search,
  Store,
} from 'lucide-react';
import { ThemeToggle } from '@/shared/components/ThemeToggle';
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
import { AssistantChat } from '@/features/customer-merchant/portal/AssistantChat';
import { useAuth } from '@/app/providers/AuthContext';

const STAGE_OPTIONS: {
  id: RouteProgressStage;
  label: string;
  eta: string;
  badgeVariant: 'neutral' | 'active' | 'success';
  photo: string;
  photoAlt: string;
  caption: string;
}[] = [
  {
    id: 'booked',
    label: 'Booked',
    eta: 'Pickup at 14:00',
    badgeVariant: 'neutral',
    photo: '/customer-parcel-hero.jpg',
    photoAlt: 'Parcel labeled and ready for doorstep collection',
    caption: 'Rate locked for 15 minutes at Colombo 03',
  },
  {
    id: 'in_transit',
    label: 'In transit',
    eta: 'Central Sort at 18:45',
    badgeVariant: 'active',
    photo: '/feature-smart-sorting.jpg',
    photoAlt: 'Parcel scanned and routed at Central Sorting Hub',
    caption: 'Scanned at Central Sort for express transfer',
  },
  {
    id: 'out_for_delivery',
    label: 'Out for delivery',
    eta: 'ETA today at 15:30',
    badgeVariant: 'active',
    photo: '/feature-courier-fleet.jpg',
    photoAlt: 'Courier en route to recipient address',
    caption: 'Courier Kasun P. is 3 stops from Kandy Dropoff',
  },
  {
    id: 'delivered',
    label: 'Delivered',
    eta: 'Signed by K. Silva',
    badgeVariant: 'success',
    photo: '/feature-proof-delivery.jpg',
    photoAlt: 'Verified doorstep proof of delivery captured',
    caption: 'Photo proof and recipient signature saved',
  },
];

const STORY_STEPS = [
  {
    step: '01',
    title: 'Quote in seconds',
    body: 'See your exact fee upfront and lock it for 15 minutes.',
    photo: '/customer-parcel-hero.jpg',
    photoAlt: 'Parcel prepared with upfront tariff quote',
    chipLabel: 'Quote locked',
    chipDetail: 'Colombo to Kandy — LKR 1,450.00',
    chipBadge: '15:00 hold',
  },
  {
    step: '02',
    title: 'Picked up at your door',
    body: 'A nearby courier collects and scans every handoff live.',
    photo: '/feature-smart-sorting.jpg',
    photoAlt: 'Regional hub dispatch and sorting workflow',
    chipLabel: 'Courier assigned',
    chipDetail: 'Kasun Perera — Western Hub',
    chipBadge: 'Live',
  },
  {
    step: '03',
    title: 'Delivered with proof',
    body: 'Photo or signature confirmation saved to your tracking link.',
    photo: '/feature-proof-delivery.jpg',
    photoAlt: 'Courier capturing proof of delivery at doorstep',
    chipLabel: 'Proof verified',
    chipDetail: 'Signed by K. Silva',
    chipBadge: 'Delivered',
  },
];

const CITIES = ['Colombo', 'Kandy', 'Galle', 'Negombo', 'Kurunegala', 'Matara'];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { accessToken, user, isAuthenticated, isRestoringSession, logout } = useAuth();
  const [trackingNumber, setTrackingNumber] = useState('');
  const [previewStage, setPreviewStage] = useState<RouteProgressStage>('out_for_delivery');
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [navVisible, setNavVisible] = useState(true);
  const [isAtTop, setIsAtTop] = useState(true);
  const [navInteracting, setNavInteracting] = useState(false);

  const lastScrollY = useRef(0);
  const storyRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        const atTop = y < 56;
        setIsAtTop(atTop);
        if (atTop) {
          setNavVisible(true);
        } else if (y > lastScrollY.current + 6) {
          setNavVisible(false);
        } else if (y < lastScrollY.current - 6) {
          setNavVisible(true);
        }
        lastScrollY.current = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Auto-hide navbar after 3s of no interaction when scrolled away from top
  useEffect(() => {
    if (!navVisible || isAtTop || navInteracting) return;
    const timer = window.setTimeout(() => {
      setNavVisible(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [navVisible, isAtTop, navInteracting]);

  useEffect(() => {
    const nodes = storyRefs.current.filter((el): el is HTMLDivElement => el !== null);
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-story-index'));
            if (!Number.isNaN(idx)) {
              setActiveStoryIndex(idx);
            }
          }
        });
      },
      { rootMargin: '-32% 0px -45% 0px', threshold: 0.1 }
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackingNumber.trim().toUpperCase();
    navigate(trimmed ? `/track/${encodeURIComponent(trimmed)}` : '/track');
  };

  const activeStageMeta = STAGE_OPTIONS.find((s) => s.id === previewStage) ?? STAGE_OPTIONS[2];

  return (
    <div data-role="PUBLIC" className="min-h-screen bg-canvas text-text transition-colors duration-150">
      {/* Feathered top-edge blur synced with floating navbar visibility */}
      <div
        aria-hidden="true"
        className={
          navVisible
            ? 'tp-top-nav-blur pointer-events-none fixed inset-x-0 top-0 z-30 h-28 opacity-100 transition-opacity duration-300'
            : 'tp-top-nav-blur pointer-events-none fixed inset-x-0 top-0 z-30 h-28 opacity-0 transition-opacity duration-300'
        }
      />

      {/* Auto-hide on scroll down or 3s idle away from top; auto-reveal on scroll up */}
      <div
        onMouseEnter={() => setNavInteracting(true)}
        onMouseLeave={() => setNavInteracting(false)}
        onFocus={() => setNavInteracting(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setNavInteracting(false);
          }
        }}
        className={
          navVisible
            ? 'sticky top-4 z-40 mx-auto max-w-screen-2xl translate-y-0 px-4 opacity-100 transition-[transform,opacity] duration-200 sm:px-8 lg:px-12'
            : 'pointer-events-none sticky top-4 z-40 mx-auto max-w-screen-2xl -translate-y-24 px-4 opacity-0 transition-[transform,opacity] duration-200 focus-within:pointer-events-auto focus-within:translate-y-0 focus-within:opacity-100 sm:px-8 lg:px-12'
        }
      >
        <header
          className={
            isAtTop
              ? 'flex items-center justify-between gap-4 rounded-full border border-border bg-surface px-4 py-2 shadow-sm sm:px-6'
              : 'flex items-center justify-between gap-4 rounded-full border border-border-strong bg-surface px-4 py-2 shadow-md sm:px-6'
          }
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-base font-semibold tracking-tight text-text"
            aria-label="SwiftDrop home"
          >
            <SwiftDropLogoMark className="size-7 rounded-full" />
            <span>SwiftDrop</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-medium text-text-muted md:flex">
            <Link to="/track" className="transition-colors hover:text-text">
              Track
            </Link>
            <Link to="/portal/book" className="transition-colors hover:text-text">
              Send
            </Link>
            <a href="#how-it-works" className="transition-colors hover:text-text">
              How it works
            </a>
            <a href="#merchants" className="transition-colors hover:text-text">
              Merchants
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {!isRestoringSession && (
              isAuthenticated ? (
                <>
                  <Button asChild variant="ghost" size="sm" className="hidden rounded-full sm:inline-flex tp-press">
                    <Link to="/dashboard">Dashboard</Link>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={logout}
                    className="hidden rounded-full sm:inline-flex tp-press"
                  >
                    Sign out
                  </Button>
                </>
              ) : (
                <Button asChild variant="ghost" size="sm" className="hidden rounded-full sm:inline-flex tp-press">
                  <Link to="/auth/login">Sign in</Link>
                </Button>
              )
            )}
            <Button asChild size="sm" className="h-9 rounded-full px-4 tp-press">
              <Link to="/portal/book">Book a pickup</Link>
            </Button>
          </div>
        </header>
      </div>

      <main>
        {/* Wide Centered Hero + 5-Layer Transit Canvas */}
        <section className="relative -mt-14 overflow-hidden border-b border-border pt-14">
          <div className="absolute inset-0 overflow-hidden">
            <TransitNetworkCanvas className="h-full w-full" />
          </div>

          <div className="relative mx-auto max-w-screen-2xl px-4 pb-16 pt-14 sm:px-8 sm:pt-20 lg:px-12 lg:pb-20">
            <div className="mx-auto max-w-3xl space-y-6 text-center tp-fade-up">
              <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-text sm:text-5xl lg:text-6xl">
                Parcel delivery, tracked to the door
              </h1>

              <p className="mx-auto max-w-xl text-base text-text-muted sm:text-lg">
                Check your rate, book a pickup, and follow every mile live.
              </p>

              <form
                onSubmit={handleTrackSubmit}
                role="search"
                aria-label="Track a parcel"
                className="mx-auto max-w-xl rounded-full border border-border-strong bg-surface p-1.5 shadow-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
              >
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-subtle"
                      aria-hidden="true"
                    />
                    <Input
                      id="landing-tracking"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="Enter tracking number (SD-20261203-00412)"
                      aria-label="Tracking number"
                      autoComplete="off"
                      className="tp-input-bare h-11 border-0 bg-transparent pl-10 font-mono text-sm shadow-none"
                    />
                  </div>
                  <Button
                    type="submit"
                    size="lg"
                    className="group h-11 gap-2 rounded-full px-5 tp-press"
                  >
                    <span>Track</span>
                    <ArrowRight
                      size={15}
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                    />
                  </Button>
                </div>
              </form>

              <div className="flex justify-center pt-1">
                <Button asChild variant="outline" className="group rounded-full px-6 tp-press">
                  <Link to="/portal/book" className="gap-2">
                    <span>Book a pickup</span>
                    <ArrowRight
                      size={15}
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                    />
                  </Link>
                </Button>
              </div>
            </div>

            {/* Wide 12-Column Living Showcase */}
            <Card className="mx-auto mt-12 w-full overflow-hidden border-border bg-surface tp-fade-up">
              <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
                {/* Stage-Synced Crossfading Photography */}
                <div className="relative min-h-72 overflow-hidden bg-chrome text-chrome-foreground lg:min-h-96">
                  {STAGE_OPTIONS.map((opt) => {
                    const isActive = opt.id === previewStage;
                    return (
                      <img
                        key={opt.id}
                        src={opt.photo}
                        alt={isActive ? opt.photoAlt : ''}
                        className={
                          isActive
                            ? 'absolute inset-0 h-full w-full scale-100 object-cover opacity-100 transition-[opacity,transform] duration-300'
                            : 'pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-0 transition-[opacity,transform] duration-300'
                        }
                      />
                    );
                  })}
                  <div className="tp-photo-scrim absolute inset-x-0 bottom-0 p-6 text-chrome-foreground">
                    <p className="font-mono text-xs text-chrome-accent">{activeStageMeta.label}</p>
                    <p className="mt-1 text-base font-medium text-chrome-foreground">
                      {activeStageMeta.caption}
                    </p>
                  </div>
                </div>

                {/* Synced Live Route Telemetry */}
                <div className="flex flex-col justify-between gap-5 border-t border-border p-6 lg:border-l lg:border-t-0">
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

                  <div className="rounded-sm border border-border bg-canvas p-3">
                    <RouteHeroGraphic stage={previewStage} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-text-muted">Inspect stage</span>
                    <div className="flex flex-wrap gap-1.5">
                      {STAGE_OPTIONS.map((opt) => (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={previewStage === opt.id ? 'default' : 'ghost'}
                          className="h-8 rounded-full px-3 text-xs tp-press"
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

        {/* Minimalist Wide 3-Step Story */}
        <section id="how-it-works" className="mx-auto max-w-screen-2xl px-4 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              From pickup to proof in three steps
            </h2>
          </div>

          <div className="mt-12 grid items-start gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
            <div className="space-y-3">
              {STORY_STEPS.map((item, idx) => {
                const isActive = idx === activeStoryIndex;
                return (
                  <div
                    key={item.step}
                    ref={(el) => {
                      storyRefs.current[idx] = el;
                    }}
                    data-story-index={idx}
                    onClick={() => setActiveStoryIndex(idx)}
                    className={
                      isActive
                        ? 'cursor-pointer rounded-md border border-border-strong bg-surface p-5 tp-card-interactive'
                        : 'cursor-pointer rounded-md border border-transparent p-5 opacity-70 transition-opacity duration-150 hover:opacity-100'
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-primary">{item.step}</span>
                      <Badge variant={isActive ? 'active' : 'neutral'} showDot={false}>
                        {isActive ? 'Viewing' : 'Select'}
                      </Badge>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-semibold text-text">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm text-text-muted">{item.body}</p>
                  </div>
                );
              })}
            </div>

            <div className="lg:sticky lg:top-24">
              <Card className="overflow-hidden border-border bg-chrome text-chrome-foreground">
                <div className="relative h-80 w-full overflow-hidden bg-chrome text-chrome-foreground sm:h-96">
                  {STORY_STEPS.map((item, idx) => {
                    const isActive = idx === activeStoryIndex;
                    return (
                      <img
                        key={item.step}
                        src={item.photo}
                        alt={isActive ? item.photoAlt : ''}
                        className={
                          isActive
                            ? 'absolute inset-0 h-full w-full scale-100 object-cover opacity-100 transition-[opacity,transform] duration-300'
                            : 'pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-0 transition-[opacity,transform] duration-300'
                        }
                      />
                    );
                  })}

                  <div className="tp-photo-scrim absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-6 text-chrome-foreground">
                    <div className="space-y-1">
                      <p className="font-mono text-xs font-medium text-chrome-accent">
                        {STORY_STEPS[activeStoryIndex].chipLabel}
                      </p>
                      <p className="font-mono text-sm font-medium text-chrome-foreground">
                        {STORY_STEPS[activeStoryIndex].chipDetail}
                      </p>
                    </div>
                    <Badge variant={activeStoryIndex === 2 ? 'success' : 'active'}>
                      {STORY_STEPS[activeStoryIndex].chipBadge}
                    </Badge>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* Wide Minimalist Dual Strip: Island Coverage & Merchants */}
        <section className="mx-auto max-w-screen-2xl px-4 pb-20 sm:px-8 lg:px-12">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="relative overflow-hidden border-border bg-surface tp-card-interactive">
              <img
                src="/feature-courier-fleet.jpg"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15"
              />
              <div className="tp-surface-scrim pointer-events-none absolute inset-0" aria-hidden="true" />
              <CardContent className="relative flex h-full flex-col justify-between gap-6 p-7 sm:p-8">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-primary">
                    <MapPin size={15} />
                    <span>Island-wide delivery</span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-text">
                    Daily dispatches across major hubs
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {CITIES.map((city) => (
                      <Badge key={city} variant="neutral" showDot={false}>
                        {city}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <Button asChild variant="outline" className="group rounded-full px-5 tp-press">
                    <Link to="/portal/book" className="gap-2">
                      <span>Check rate and book</span>
                      <ArrowRight
                        size={15}
                        className="transition-transform duration-150 group-hover:translate-x-0.5"
                      />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card
              id="merchants"
              className="relative overflow-hidden border-chrome-line bg-chrome text-chrome-foreground tp-card-interactive"
            >
              <img
                src="/merchant-fulfillment-hero.jpg"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
              />
              <div className="tp-chrome-scrim pointer-events-none absolute inset-0" aria-hidden="true" />
              <CardContent className="relative flex h-full flex-col justify-between gap-6 p-7 sm:p-8">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-chrome-accent">
                    <Store size={15} />
                    <span>For merchants</span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight">
                    Ship orders at scale
                  </h2>
                  <ul className="space-y-2 text-sm text-chrome-muted">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="shrink-0 text-chrome-accent" />
                      <span>Bulk CSV upload and automated API booking</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="shrink-0 text-chrome-accent" />
                      <span>Real-time webhook status updates</span>
                    </li>
                  </ul>
                </div>

                <div>
                  <Button asChild variant="secondary" className="group rounded-full px-5 tp-press">
                    <Link to="/portal/merchants/apply" className="gap-2">
                      <span>Apply as a merchant</span>
                      <ArrowRight
                        size={15}
                        className="transition-transform duration-150 group-hover:translate-x-0.5"
                      />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      {/* Wide Minimalist Footer */}
      <footer className="border-t border-border bg-surface py-8">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-4 px-4 text-sm text-text-muted sm:px-8 lg:px-12">
          <div className="flex items-center gap-2.5">
            <SwiftDropLogoMark className="size-7 rounded-full" />
            <span className="font-display font-semibold text-text">SwiftDrop</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link to="/track" className="hover:text-text">
              Track
            </Link>
            <Link to="/portal/book" className="hover:text-text">
              Book
            </Link>
            {isAuthenticated ? (
              <Link to="/dashboard" className="hover:text-text">
                Dashboard
              </Link>
            ) : (
              <>
                <Link to="/auth/login" className="hover:text-text">
                  Sign in
                </Link>
                <Link to="/auth/register" className="hover:text-text">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>

      <AssistantChat token={accessToken} role={user?.role ?? 'PUBLIC'} />
    </div>
  );
};
