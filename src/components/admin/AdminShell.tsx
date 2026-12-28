'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Plus,
  Package,
  Store,
  Clock,
  Settings,
  ExternalLink,
  LogOut,
  Box,
  Menu,
  X,
  RotateCcw,
  RefreshCw,
  Layers
} from 'lucide-react';
import { COUNTRIES } from '@/lib/constants/countries';
import { useToast } from '@/components/ui/ToastProvider';
import { AdminStoreProvider, useAdminStore } from './AdminStoreContext';

const NAV_ITEMS = [
  { href: '/admin', label: 'Guias & Operação', icon: LayoutDashboard, exact: true },
  { href: '/admin/reembolsos', label: 'Pedidos de Reembolso', icon: RotateCcw },
  { href: '/admin/rastreios/novo', label: 'Emitir Guia Manual', icon: Plus },
  { href: '/admin/produtos', label: 'Catálogo de Produtos', icon: Package },
  { href: '/admin/shopify', label: 'Integrações Shopify', icon: Store },
  { href: '/admin/appmax', label: 'Integrações Appmax', icon: Layers },
  { href: '/admin/fretes', label: 'Tabelas de Prazo (SLA)', icon: Clock },
  { href: '/admin/configuracoes', label: 'Configurações', icon: Settings }
];

function StoreWorkspaceBar() {
  const pathname = usePathname();
  const { toast } = useToast();
  const {
    stores,
    realStores,
    demoStores,
    selectedStoreId,
    selectedStore,
    setSelectedStoreId,
    refreshStores,
    notifyDataSynced
  } = useAdminStore();
  const [syncing, setSyncing] = useState(false);

  // Hide switcher on global settings/SLA/Appmax pages where rules are shared across all stores
  if (
    pathname.startsWith('/admin/configuracoes') ||
    pathname.startsWith('/admin/fretes') ||
    pathname.startsWith('/admin/appmax')
  ) {
    return null;
  }

  const handleQuickSyncSelectedStore = async () => {
    if (!selectedStore) return;
    setSyncing(true);
    try {
      const [ordRes, prodRes] = await Promise.all([
        fetch(`/api/admin/shopify/stores/${selectedStore.id}/sync`, { method: 'POST' }),
        fetch(`/api/admin/shopify/stores/${selectedStore.id}/sync-products`, { method: 'POST' })
      ]);
      const ordData = await ordRes.json();
      const prodData = await prodRes.json().catch(() => ({}));
      if (ordRes.ok) {
        toast(
          `${selectedStore.storeLabel}: ${ordData.totalFound ?? 0} pedido(s) na Shopify (${ordData.imported || 0} novo(s)) • ${prodData.totalFound ?? 0} produto(s) sincronizado(s)!`,
          'success'
        );
        await refreshStores();
        notifyDataSynced();
      } else {
        toast(ordData.error || 'Erro ao sincronizar loja.', 'error');
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-7 py-2.5 sticky top-0 z-20">
      <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
            <Store className="w-3.5 h-3.5 text-slate-500" />
            Painel Shopify:
          </span>

          {/* Real Connected Stores First */}
          {realStores.map((st) => {
            const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
            const active = selectedStoreId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStoreId(st.id)}
                className={`h-8 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{c.flag}</span>
                <span>{st.storeLabel}</span>
              </button>
            );
          })}

          {/* All Stores Option */}
          <button
            type="button"
            onClick={() => setSelectedStoreId('ALL')}
            className={`h-8 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-medium border transition-colors shrink-0 cursor-pointer ${
              selectedStoreId === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Todas ({stores.length})</span>
          </button>

          {/* Manual Guides / Products */}
          <button
            type="button"
            onClick={() => setSelectedStoreId('MANUAL')}
            className={`h-8 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium border transition-colors shrink-0 cursor-pointer ${
              selectedStoreId === 'MANUAL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span>Avulsos / Manuais</span>
          </button>

          {/* Demo stores dropdown/pills only if no real store or explicitly chosen */}
          {demoStores.length > 0 && realStores.length === 0 &&
            demoStores.map((st) => {
              const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
              const active = selectedStoreId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStoreId(st.id)}
                  className={`h-8 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium border shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50/60 text-amber-800 border-amber-200 hover:bg-amber-100/70'
                  }`}
                >
                  <span>{c.flag}</span>
                  <span>{st.storeLabel}</span>
                </button>
              );
            })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedStore && !selectedStore.accessToken.startsWith('shpat_demo') && (
            <button
              type="button"
              onClick={handleQuickSyncSelectedStore}
              disabled={syncing}
              className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar Pedidos & Produtos'}</span>
            </button>
          )}
          <Link
            href="/admin/shopify"
            className="h-8 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 text-xs font-medium text-slate-600"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Shopify</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({
  children,
  brandName,
  logoUrl
}: {
  children: React.ReactNode;
  brandName: string;
  logoUrl?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await fetch('/api/admin/auth/logout', { method: 'POST' });
    toast('Sessão encerrada.', 'info');
    router.push('/admin/login');
    router.refresh();
  };

  const renderLinks = () => (
    <nav className="flex-1 px-2.5 py-3 space-y-0.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] transition-colors ${
              active
                ? 'bg-slate-900 text-white font-medium'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-normal'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <AdminStoreProvider>
      <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
        {/* Enterprise White Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-56 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
          <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={brandName}
                className="h-10 w-auto max-w-[180px] object-contain shrink-0"
              />
            ) : (
              <>
                <div className="w-7 h-7 rounded bg-slate-900 flex items-center justify-center text-white shrink-0">
                  <Box className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="font-semibold text-[13px] text-slate-900 block truncate leading-tight">
                    {brandName}
                  </span>
                  <span className="text-[11px] text-slate-400 block leading-tight">
                    Operações LATAM
                  </span>
                </div>
              </>
            )}
          </div>

          {renderLinks()}

          <div className="p-2.5 border-t border-slate-200 space-y-0.5">
            <Link
              href="/"
              target="_blank"
              className="flex items-center justify-between px-3 py-2 rounded-md text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <span>Portal público (ES)</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </Link>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Encerrar sessão</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/40"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative w-64 max-w-[82vw] bg-white flex flex-col z-10 border-r border-slate-200">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-slate-900 text-white flex items-center justify-center">
                    <Box className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-semibold text-sm truncate">{brandName}</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="text-slate-400 hover:text-slate-900">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderLinks()}
              <div className="p-2.5 border-t border-slate-200 space-y-1">
                <Link
                  href="/"
                  target="_blank"
                  className="flex items-center justify-between px-3 py-2 rounded-md text-xs text-slate-600 hover:bg-slate-100"
                >
                  <span>Portal público (ES)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs text-rose-600 hover:bg-rose-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 lg:pl-56 flex flex-col min-w-0">
          {/* Mobile Header */}
          <header className="lg:hidden h-13 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
            <button
              onClick={() => setMobileOpen(true)}
              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900"
            >
              <Menu className="w-4 h-4" />
              <span>{brandName}</span>
            </button>
            <Link
              href="/admin/rastreios/novo"
              className="text-xs font-medium bg-slate-900 text-white px-3 py-1.5 rounded-md"
            >
              + Emitir guia
            </Link>
          </header>

          {/* Global Per-Store Dashboard Switcher */}
          <StoreWorkspaceBar />

          <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1320px] w-full mx-auto">{children}</main>
        </div>
      </div>
    </AdminStoreProvider>
  );
}
