'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ShopifyStore } from '@/lib/types';

const STORAGE_KEY = 'logirutas_active_shopify_store_id';

interface AdminStoreContextValue {
  stores: ShopifyStore[];
  realStores: ShopifyStore[];
  demoStores: ShopifyStore[];
  selectedStoreId: string; // 'ALL' | 'MANUAL' | store.id
  selectedStore: ShopifyStore | null;
  loadingStores: boolean;
  syncVersion: number;
  setSelectedStoreId: (id: string) => void;
  refreshStores: () => Promise<void>;
  notifyDataSynced: () => void;
}

const AdminStoreContext = createContext<AdminStoreContextValue>({
  stores: [],
  realStores: [],
  demoStores: [],
  selectedStoreId: 'ALL',
  selectedStore: null,
  loadingStores: true,
  syncVersion: 0,
  setSelectedStoreId: () => {},
  refreshStores: async () => {},
  notifyDataSynced: () => {}
});

export function AdminStoreProvider({ children }: { children: React.ReactNode }) {
  const [stores, setStores] = useState<ShopifyStore[]>([]);
  const [selectedStoreId, setSelectedStoreIdState] = useState<string>('ALL');
  const [loadingStores, setLoadingStores] = useState(true);
  const [syncVersion, setSyncVersion] = useState(0);

  const realStores = useMemo(
    () => stores.filter((s) => !s.accessToken.startsWith('shpat_demo')),
    [stores]
  );
  const demoStores = useMemo(
    () => stores.filter((s) => s.accessToken.startsWith('shpat_demo')),
    [stores]
  );

  const setSelectedStoreId = useCallback((id: string) => {
    setSelectedStoreIdState(id);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  }, []);

  const refreshStores = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/shopify/stores');
      const data = await res.json();
      if (res.ok) {
        const list: ShopifyStore[] = data.stores || [];
        setStores(list);

        const nonDemo = list.filter((s) => !s.accessToken.startsWith('shpat_demo'));
        const saved =
          typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;

        const savedStillValid =
          saved === 'ALL' ||
          saved === 'MANUAL' ||
          (saved && list.some((s) => s.id === saved));

        if (savedStillValid && saved) {
          setSelectedStoreIdState(saved);
        } else if (nonDemo.length > 0) {
          // Automatically focus the user's real connected Shopify store so Demo stores don't mix in!
          setSelectedStoreIdState(nonDemo[0].id);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_KEY, nonDemo[0].id);
          }
        } else {
          setSelectedStoreIdState('ALL');
        }
      }
    } finally {
      setLoadingStores(false);
    }
  }, []);

  useEffect(() => {
    refreshStores();
  }, [refreshStores]);

  const notifyDataSynced = useCallback(() => {
    setSyncVersion((v) => v + 1);
  }, []);

  const selectedStore = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) || null,
    [stores, selectedStoreId]
  );

  return (
    <AdminStoreContext.Provider
      value={{
        stores,
        realStores,
        demoStores,
        selectedStoreId,
        selectedStore,
        loadingStores,
        syncVersion,
        setSelectedStoreId,
        refreshStores,
        notifyDataSynced
      }}
    >
      {children}
    </AdminStoreContext.Provider>
  );
}

export function useAdminStore() {
  return useContext(AdminStoreContext);
}
