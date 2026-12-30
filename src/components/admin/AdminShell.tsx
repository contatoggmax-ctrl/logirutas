'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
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
  CreditCard,
  FileCheck2
} from 'lucide-react';
import { COUNTRIES } from '@/lib/constants/countries';
import { useToast } from '@/components/ui/ToastProvider';
import { AdminStoreProvider, useAdminStore } from './AdminStoreContext';

interface NavGroup {
  title: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    exact?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Operação',
    items: [
      { href: '/admin', label: 'Pedidos & Rastreios', icon: LayoutDashboard, exact: true },
      { href: '/admin/appmax', label: 'Appmax & Saques', icon: CreditCard },
      { href: '/admin/relatorio-auditoria', label: 'Relatório Auditoria', icon: FileCheck2 },
      { href: '/admin/reembolsos', label: 'Reembolsos', icon: RotateCcw }
    ]
  },
  {
    title: 'Catálogo & Entrega',
    items: [
      { href: '/admin/produtos', label: 'Produtos', icon: Package },
      { href: '/admin/fretes', label: 'Prazos de Entrega', icon: Clock }
    ]
  },
  {
    title: 'Conexões & Sistema',
    items: [
      { href: '/admin/shopify', label: 'Lojas Shopify', icon: Store },
      { href: '/admin/configuracoes', label: 'Marca & E-mails', icon: Settings }
    ]
  }
];

function StoreWorkspaceBar() {
  const pathname = usePathname();
  const { toast } = useToast();
  const {
    realStores,
    demoStores,
    selectedStoreId,
    selectedStore,
    setSelectedStoreId,
    refreshStores,
    notifyDataSynced
  } = useAdminStore();
  const [syncing, setSyncing] = useState(false);

  // Show store filter bar ONLY on pages where filtering orders/refunds by Shopify store is relevant
  const showBar = pathname === '/admin' || pathname.startsWith('/admin/reembolsos');
  if (!showBar) {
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
          `${selectedStore.storeLabel}: ${ordData.totalFound ?? 0} pedido(s) (${ordData.imported || 0} novo(s)) • ${prodData.totalFound ?? 0} produto(s)!`,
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
    <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 sticky top-0 z-20">
      <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Store className="w-3.5 h-3.5 text-slate-400" />
            Visão:
          </span>

          <select
            value={selectedStoreId}
            onChange={(e) => setSelectedStoreId(e.target.value)}
            className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-900"
          >
            <option value="ALL">Todas as Lojas &amp; Origens</option>
            {realStores.map((st) => {
              const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
              return (
                <option key={st.id} value={st.id}>
                  {c.flag} Shopify: {st.storeLabel}
                </option>
              );
            })}
            <option value="MANUAL">Guias Avulsas / Appmax</option>
            {demoStores.length > 0 &&
              realStores.length === 0 &&
              demoStores.map((st) => {
                const c = COUNTRIES[st.defaultCountry] || COUNTRIES.MX;
                return (
                  <option key={st.id} value={st.id}>
                    {c.flag} {st.storeLabel}
                  </option>
                );
              })}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {selectedStore && !selectedStore.accessToken.startsWith('shpat_demo') && (
            <button
              type="button"
              onClick={handleQuickSyncSelectedStore}
              disabled={syncing}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar esta Shopify'}</span>
            </button>
          )}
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
    <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href || pathname.startsWith('/admin/rastreios')
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] transition-colors ${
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
        </div>
      ))}
    </nav>
  );

  return (
    <AdminStoreProvider>
      <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex overflow-x-hidden">
        {/* Clean Grouped Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-56 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
          <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={brandName}
                className="h-9 w-auto max-w-[176px] object-contain shrink-0"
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
                    Painel Administrativo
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
              className="flex items-center justify-between px-2.5 py-2 rounded-md text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <span>Portal de Rastreio</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </Link>
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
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
                <span className="font-semibold text-sm truncate">{brandName}</span>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="text-slate-400 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderLinks()}
              <div className="p-2.5 border-t border-slate-200 space-y-1">
                <Link
                  href="/"
                  target="_blank"
                  className="flex items-center justify-between px-2.5 py-2 rounded-md text-xs text-slate-600 hover:bg-slate-100"
                >
                  <span>Portal de Rastreio</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs text-rose-600 hover:bg-rose-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Area (strict min-w-0 & overflow-x-hidden so nothing causes horizontal scroll) */}
        <div className="flex-1 lg:pl-56 flex flex-col min-w-0 overflow-x-hidden">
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
              + Nova guia
            </Link>
          </header>

          <StoreWorkspaceBar />

          <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto min-w-0">
            {children}
          </main>
        </div>
      </div>
    </AdminStoreProvider>
  );
}
