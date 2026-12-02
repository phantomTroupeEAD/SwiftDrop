import { cn } from '@/shared/lib/utils';

export function TransitFlowBackdrop({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1440 620"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      className={cn('pointer-events-none select-none', className)}
      aria-hidden="true"
    >
      {/* Subtle cartographic hairline grid */}
      <g className="stroke-border" strokeWidth="1" opacity="0.45">
        <path d="M0 120H1440M0 240H1440M0 360H1440M0 480H1440" />
        <path d="M240 0V620M480 0V620M720 0V620M960 0V620M1200 0V620" />
      </g>

      {/* Base quiet transit curves */}
      <path
        d="M-60 220 C 320 140, 560 320, 920 210 C 1140 140, 1300 220, 1500 170"
        className="stroke-border-strong"
        strokeWidth="1.25"
        opacity="0.35"
      />
      <path
        d="M-60 380 C 280 450, 620 260, 980 370 C 1200 435, 1340 340, 1500 360"
        className="stroke-border-strong"
        strokeWidth="1.25"
        opacity="0.3"
      />

      {/* Flowing transit streams */}
      <path
        d="M-60 220 C 320 140, 560 320, 920 210 C 1140 140, 1300 220, 1500 170"
        className="stroke-primary tp-bg-flow"
        strokeWidth="1.75"
        strokeDasharray="10 14"
        strokeLinecap="round"
        opacity="0.35"
      />
      <path
        d="M-60 380 C 280 450, 620 260, 980 370 C 1200 435, 1340 340, 1500 360"
        className="stroke-primary tp-bg-flow-slow"
        strokeWidth="1.5"
        strokeDasharray="8 16"
        strokeLinecap="round"
        opacity="0.25"
      />
    </svg>
  );
}

export function SwiftDropLogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-grid size-8 shrink-0 place-items-center rounded-sm bg-chrome text-primary transition-transform duration-150',
        className
      )}
      aria-hidden="true"
    >
      <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
        <path
          d="M16 5.5L25 10.75V21.25L16 26.5L7 21.25V10.75L16 5.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 11L16 16M16 16L24.5 11M16 16V26"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.6"
        />
        <path
          d="M12.5 12.25L19.5 12.25L16 16L20.5 16L14 22.5"
          className="stroke-chrome-foreground"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export type RouteProgressStage = 'booked' | 'in_transit' | 'out_for_delivery' | 'delivered';

export function RouteHeroGraphic({
  stage = 'out_for_delivery',
  className,
}: {
  stage?: RouteProgressStage;
  className?: string;
}) {
  const progressMap: Record<RouteProgressStage, number> = {
    booked: 12,
    in_transit: 52,
    out_for_delivery: 78,
    delivered: 100,
  };
  const pct = progressMap[stage];

  return (
    <svg
      viewBox="0 0 460 220"
      fill="none"
      className={cn('w-full h-auto select-none', className)}
      role="img"
      aria-label="Live parcel route telemetry diagram"
    >
      {/* Subtle cartographic grid */}
      <g className="stroke-border" strokeWidth="1" strokeDasharray="3 4" opacity="0.65">
        <path d="M0 44H460M0 88H460M0 132H460M0 176H460" />
        <path d="M92 0V220M184 0V220M276 0V220M368 0V220" />
      </g>

      {/* Secondary feeder route */}
      <path
        d="M52 152 C 110 152, 130 76, 224 94"
        className="stroke-border-strong"
        strokeWidth="1.25"
        strokeDasharray="4 4"
      />

      {/* Main route track (remaining) */}
      <path
        d="M52 152 C 145 152, 165 62, 245 78 C 315 92, 345 138, 408 68"
        className="stroke-border-strong"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Animated active route overlay */}
      <path
        d="M52 152 C 145 152, 165 62, 245 78 C 315 92, 345 138, 408 68"
        className="stroke-primary tp-route-dash"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="8 6"
        opacity={pct > 0 ? 1 : 0.3}
      />

      {/* Origin Node: Colombo */}
      <g transform="translate(52, 152)">
        <circle r="14" className="fill-primary-tint" />
        <circle r="6" className="fill-surface stroke-primary" strokeWidth="2.5" />
        <text
          x="0"
          y="28"
          textAnchor="middle"
          fontSize="11"
          className="fill-text font-sans font-medium"
        >
          Colombo Hub
        </text>
      </g>

      {/* Transit Hub Node */}
      <g transform="translate(245, 78)">
        <circle r="11" className="fill-surface-subtle stroke-border-strong" strokeWidth="1.5" />
        <circle r="4" className="fill-primary" />
        <text
          x="0"
          y="-18"
          textAnchor="middle"
          fontSize="10"
          className="fill-text-muted font-mono"
        >
          CENTRAL SORT
        </text>
      </g>

      {/* Live Courier / Parcel Pulse Node */}
      {stage !== 'delivered' && (
        <g transform={stage === 'booked' ? 'translate(84, 148)' : stage === 'in_transit' ? 'translate(245, 78)' : 'translate(342, 108)'}>
          <circle r="16" className="fill-primary-tint tp-radar-ring" />
          <circle r="7" className="fill-primary stroke-surface" strokeWidth="2" />
        </g>
      )}

      {/* Destination Node: Kandy */}
      <g transform="translate(408, 68)">
        <circle
          r="14"
          className={stage === 'delivered' ? 'fill-status-success-bg' : 'fill-surface-subtle'}
        />
        <circle
          r="6"
          className={
            stage === 'delivered'
              ? 'fill-status-success-ink stroke-surface'
              : 'fill-surface stroke-border-strong'
          }
          strokeWidth="2.5"
        />
        <text
          x="0"
          y="28"
          textAnchor="middle"
          fontSize="11"
          className="fill-text font-sans font-medium"
        >
          Kandy Dropoff
        </text>
      </g>

      {/* Telemetry readout pill inside SVG */}
      <g transform="translate(16, 16)">
        <rect width="112" height="26" rx="6" className="fill-surface stroke-border" strokeWidth="1" />
        <circle cx="14" cy="13" r="3.5" className="fill-status-success-ink" />
        <text x="24" y="17" fontSize="10" className="fill-text font-mono font-medium">
          ROUTE {pct}%
        </text>
      </g>
    </svg>
  );
}

export type EmptyVectorVariant =
  | 'no-parcels'
  | 'no-webhooks'
  | 'no-route-match'
  | 'no-failed-deliveries';

export function EmptyStateVector({
  variant,
  className,
}: {
  variant: EmptyVectorVariant;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      className={cn('w-44 h-28 select-none', className)}
      aria-hidden="true"
    >
      <rect x="6" y="6" width="168" height="108" rx="12" className="fill-surface-subtle stroke-border" strokeWidth="1" />
      <path d="M24 60H156" className="stroke-border" strokeWidth="1" strokeDasharray="3 3" />

      {variant === 'no-parcels' && (
        <g transform="translate(62, 28)">
          <path
            d="M28 4L52 17V43L28 56L4 43V17L28 4Z"
            className="fill-surface stroke-border-strong"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M4 17L28 30M28 30L52 17M28 30V56"
            className="stroke-border-strong"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="28" cy="30" r="4" className="fill-primary" />
        </g>
      )}

      {variant === 'no-webhooks' && (
        <g transform="translate(36, 36)">
          <rect x="0" y="10" width="28" height="28" rx="6" className="fill-surface stroke-border-strong" strokeWidth="1.5" />
          <rect x="80" y="10" width="28" height="28" rx="6" className="fill-surface stroke-border-strong" strokeWidth="1.5" />
          <path d="M28 24H80" className="stroke-primary tp-route-dash" strokeWidth="1.75" strokeDasharray="5 4" />
          <circle cx="54" cy="24" r="5" className="fill-primary" />
        </g>
      )}

      {variant === 'no-route-match' && (
        <g transform="translate(66, 34)">
          <circle cx="22" cy="22" r="16" className="fill-surface stroke-border-strong" strokeWidth="1.5" />
          <path d="M34 34L46 46" className="stroke-primary" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 22H28" className="stroke-border-strong" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}

      {variant === 'no-failed-deliveries' && (
        <g transform="translate(66, 30)">
          <path
            d="M24 4L42 11V25C42 36.5 34.2 46.8 24 50C13.8 46.8 6 36.5 6 25V11L24 4Z"
            className="fill-status-success-bg stroke-status-success-ink"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M17 26L22 31L32 20"
            className="stroke-status-success-ink"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}
    </svg>
  );
}
