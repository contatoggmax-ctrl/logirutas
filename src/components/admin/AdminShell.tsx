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
  RotateCcw
} from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';

const NAV_ITEMS = [
  { href: '/admin', label: 'Guias & Operação', icon: LayoutDashboard, exact: true },
  { href: '/admin/reembolsos', label: 'Pedidos de Reembolso', icon: RotateCcw },
  { href: '/admin/rastreios/novo', label: 'Emitir Guia Manual', icon: Plus },
  { href: '/admin/produtos', label: 'Catálogo de Produtos', icon: Package },
  { href: '/admin/shopify', label: 'Integrações Shopify', icon: Store },
  { href: '/admin/fretes', label: 'Tabelas de Prazo (SLA)', icon: Clock },
  { href: '/admin/configuracoes', label: 'Configurações', icon: Settings }
];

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
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
      {/* Enterprise White Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-56 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={brandName}
              className="h-9 w-auto max-w-[175px] object-contain drop-shadow-[0_1px_1px_rgba(15,23,42,0.14)] shrink-0"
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
        <header className="lg:hidden h-13 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-20">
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

        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1320px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
