import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';

type BookingDraftState = {
  userId?: string;
  step: number;
  category: string;
  draft: Record<string, string>;
};

interface PortalStoreState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  seenToastIds: string[];
  markToastSeen: (id: string) => void;
  bookingSession: BookingDraftState | null;
  saveBookingSession: (session: BookingDraftState) => void;
  clearBookingSession: () => void;
}

const THEME_STORAGE_KEY = 'swiftdrop-theme';
const BOOKING_STORAGE_KEY = 'swiftdrop-booking-draft';

export function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.setAttribute('data-theme', 'dark');
  } else {
    root.removeAttribute('data-theme');
  }
}

export function hydrateTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { theme?: ThemeMode } };
      const saved = parsed?.state?.theme;
      if (saved === 'dark' || saved === 'light') {
        applyThemeToDocument(saved);
        return saved;
      }
    }
  } catch {
    // Ignore storage parse errors
  }
  return 'light';
}

function readInitialBookingSession(): BookingDraftState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(BOOKING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookingDraftState;
    if (parsed && typeof parsed.draft === 'object') return parsed;
  } catch {
    // Ignore storage parse errors
  }
  return null;
}

export const usePortalStore = create<PortalStoreState>()(
  persist(
    (set) => ({
      theme: 'light',
      setTheme: (theme) => {
        applyThemeToDocument(theme);
        set({ theme });
      },
      commandPaletteOpen: false,
      setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
      toggleCommandPalette: () => set((s) => ({ commandPaletteOpen: !s.commandPaletteOpen })),
      seenToastIds: [],
      markToastSeen: (id) =>
        set((s) => {
          if (s.seenToastIds.includes(id)) return s;
          return { seenToastIds: [id, ...s.seenToastIds].slice(0, 100) };
        }),
      bookingSession: readInitialBookingSession(),
      saveBookingSession: (session) => {
        try {
          window.sessionStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(session));
        } catch {
          // Ignore quota errors
        }
        set({ bookingSession: session });
      },
      clearBookingSession: () => {
        try {
          window.sessionStorage.removeItem(BOOKING_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        set({ bookingSession: null });
      },
    }),
    {
      name: THEME_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ theme: state.theme }),
      onRehydrateStorage: () => (state) => {
        if (state?.theme) {
          applyThemeToDocument(state.theme);
        }
      },
    },
  ),
);
