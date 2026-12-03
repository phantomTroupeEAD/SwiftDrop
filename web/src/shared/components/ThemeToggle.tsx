import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/lib/utils';
import { usePortalStore } from '@/shared/stores/portalStore';

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => { ready: Promise<void> };
};

export function useDarkTheme(): [boolean, (e?: React.MouseEvent<HTMLElement>) => void] {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') === 'dark';
    }
    return false;
  });

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDark(root.getAttribute('data-theme') === 'dark');
    });
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const setPersistedTheme = usePortalStore((s) => s.setTheme);

  const toggleTheme = (e?: React.MouseEvent<HTMLElement>) => {
    const root = document.documentElement;
    const nextDark = root.getAttribute('data-theme') !== 'dark';

    const applyTheme = () => {
      setPersistedTheme(nextDark ? 'dark' : 'light');
      setIsDark(nextDark);
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as ViewTransitionDoc;

    if (reducedMotion || typeof doc.startViewTransition !== 'function') {
      applyTheme();
      return;
    }

    const rect = e?.currentTarget?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : 0;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = doc.startViewTransition(() => {
      applyTheme();
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    });
  };

  return [isDark, toggleTheme];
}

export function ThemeToggle({
  className,
  showLabel = false,
  variant = 'ghost',
}: {
  className?: string;
  showLabel?: boolean;
  variant?: 'ghost' | 'outline';
}) {
  const [isDark, toggleTheme] = useDarkTheme();

  return (
    <Button
      type="button"
      variant={variant}
      size={showLabel ? 'sm' : 'icon'}
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        showLabel ? 'h-9 gap-1.5 tp-press' : 'relative size-9 overflow-hidden rounded-full tp-press',
        className
      )}
    >
      <span className="relative grid size-4 place-items-center" aria-hidden="true">
        <Sun
          size={16}
          className={
            isDark
              ? 'rotate-0 scale-100 opacity-100 transition-[transform,opacity] duration-200'
              : 'absolute -rotate-90 scale-0 opacity-0 transition-[transform,opacity] duration-200'
          }
        />
        <Moon
          size={16}
          className={
            !isDark
              ? 'rotate-0 scale-100 opacity-100 transition-[transform,opacity] duration-200'
              : 'absolute rotate-90 scale-0 opacity-0 transition-[transform,opacity] duration-200'
          }
        />
      </span>
      {showLabel && <span>{isDark ? 'Light' : 'Dark'}</span>}
    </Button>
  );
}
