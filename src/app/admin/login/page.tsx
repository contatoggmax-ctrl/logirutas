'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Box, ArrowRight } from 'lucide-react';
import { useToast } from '@/components/ui/ToastProvider';

export default function AdminLoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email: username, password })
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Credenciais incorretas.', 'error');
        setLoading(false);
        return;
      }
      router.push('/admin');
      router.refresh();
    } catch {
      toast('Erro de conexão ao realizar login.', 'error');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-center items-center px-4 py-12 text-slate-900">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-slate-900 text-white flex items-center justify-center">
            <Box className="w-4 h-4" />
          </div>
          <span className="font-semibold text-base tracking-tight text-slate-900">
            Backoffice Logístico
          </span>
        </div>

        <form
          onSubmit={handleLogin}
          className="bg-white border border-slate-200 rounded-lg p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4"
        >
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-slate-900">Acesso operacional</h1>
            <p className="text-xs text-slate-500">
              Entre com suas credenciais administrativas para gerenciar guias e integrações.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Usuário
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full h-9 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
              placeholder="Digite seu usuário"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Senha
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full h-9 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? 'Autenticando...' : 'Acessar painel'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <Link href="/" className="hover:text-slate-700 transition-colors">
            ← Portal público de consulta
          </Link>
          <span className="font-mono text-[11px]">AR · CL · CO · MX</span>
        </div>
      </div>
    </div>
  );
}
