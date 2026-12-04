import { cn } from '@/shared/lib/utils';

interface SwiftDropLoaderProps {
  label?: string;
  overlay?: boolean;
  visible?: boolean;
  className?: string;
}

export function SwiftDropLoader({
  label = 'Loading SwiftDrop…',
  overlay = false,
  visible = true,
  className,
}: SwiftDropLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn(
        overlay
          ? 'fixed inset-0 z-50 grid place-items-center bg-canvas transition-opacity duration-200'
          : 'grid min-h-screen w-full place-items-center bg-canvas',
        overlay && !visible && 'pointer-events-none opacity-0',
        overlay && visible && 'opacity-100',
        className
      )}
    >
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        {/* Animated S + Drop Vector Logo */}
        <div className="grid size-14 place-items-center rounded-md border border-chrome-line bg-chrome text-chrome-accent shadow-sm">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path
              d="M9.5 9.5H23.5L19.5 14.5H13.5L11 17.5L7 12.5C6.3 11.6 7 9.5 9.5 9.5Z"
              fill="currentColor"
              className="tp-logo-wing"
            />
            <path
              d="M22.5 22.5H8.5L12.5 17.5H18.5L21 14.5L25 19.5C25.7 20.4 25 22.5 22.5 22.5Z"
              className="fill-chrome-foreground tp-logo-drop"
            />
          </svg>
        </div>

        {/* Brand Wordmark */}
        <span className="font-display text-xl font-semibold tracking-tight text-text">
          SwiftDrop
        </span>

        {/* Smooth Indeterminate Progress Track */}
        <div className="h-1 w-32 overflow-hidden rounded-full bg-surface-active">
          <div className="tp-loader-bar h-full w-1/2 rounded-full bg-primary" />
        </div>

        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
