import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type CourierTab = 'stops' | 'scan' | 'activity' | 'shift';
export type CourierStatusFilter = 'all' | 'out_for_delivery' | 'assigned' | 'failed';
export type CourierSortOption = 'priority' | 'zone' | 'pin' | 'oldest';

export type CourierActivityItem = {
  id: string;
  parcelId: string;
  trackingNumber: string;
  recipientName: string;
  city: string;
  outcome: 'DELIVERED' | 'FAILED';
  proofType?: 'PHOTO' | 'SIGNATURE';
  reasonCode?: string;
  timestamp: string;
  offlinePending?: boolean;
};

interface CourierStoreState {
  activeTab: CourierTab;
  setActiveTab: (tab: CourierTab) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: CourierStatusFilter;
  setStatusFilter: (filter: CourierStatusFilter) => void;
  zoneFilter: string;
  setZoneFilter: (zone: string) => void;
  sortBy: CourierSortOption;
  setSortBy: (sort: CourierSortOption) => void;
  sunlightMode: boolean;
  setSunlightMode: (enabled: boolean) => void;
  onboardingDismissed: boolean;
  dismissOnboarding: () => void;
  todayActivity: CourierActivityItem[];
  logActivity: (item: CourierActivityItem) => void;
  markActivitySynced: (id: string) => void;
}

export const useCourierStore = create<CourierStoreState>()(
  persist(
    (set) => ({
      activeTab: 'stops',
      setActiveTab: (activeTab) => set({ activeTab }),
      searchQuery: '',
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      statusFilter: 'all',
      setStatusFilter: (statusFilter) => set({ statusFilter }),
      zoneFilter: 'ALL',
      setZoneFilter: (zoneFilter) => set({ zoneFilter }),
      sortBy: 'priority',
      setSortBy: (sortBy) => set({ sortBy }),
      sunlightMode: false,
      setSunlightMode: (sunlightMode) => set({ sunlightMode }),
      onboardingDismissed: false,
      dismissOnboarding: () => set({ onboardingDismissed: true }),
      todayActivity: [],
      logActivity: (item) =>
        set((state) => ({
          todayActivity: [item, ...state.todayActivity.filter((x) => x.id !== item.id)].slice(0, 100),
        })),
      markActivitySynced: (id) =>
        set((state) => ({
          todayActivity: state.todayActivity.map((item) =>
            item.id === id ? { ...item, offlinePending: false } : item,
          ),
        })),
    }),
    {
      name: 'swiftdrop-courier-prefs',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sortBy: state.sortBy,
        sunlightMode: state.sunlightMode,
        onboardingDismissed: state.onboardingDismissed,
        todayActivity: state.todayActivity,
      }),
    },
  ),
);
