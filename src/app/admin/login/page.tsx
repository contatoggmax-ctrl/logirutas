'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';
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
    <div className="min-h-screen bg-[#F4F5F7] flex flex-col justify-center items-center px-4 py-12 text-[#0C1726]">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex items-center justify-between">
          <img
            src="/logo-logirutas.png"
            alt="LogiRutas"
            className="h-9 w-auto object-contain block"
          />
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Lock className="w-3 h-3" />
            Backoffice
          </span>
        </div>

        <form
          onSubmit={handleLogin}
          className="bg-white border border-slate-200/95 rounded-md p-6 shadow-carrier space-y-4"
        >
          <div className="space-y-1 pb-1 border-b border-slate-100">
            <h1 className="text-base font-bold text-[#0C1726]">
              Acesso Operacional Restrito
            </h1>
            <p className="text-xs text-slate-500">
              Autentique-se para gerenciar guias, lojas e integrações.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Usuário
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full h-10 rounded border border-slate-300 px-3 text-sm text-[#0C1726] focus:outline-none focus:border-[#0C1726] focus:ring-1 focus:ring-[#0C1726]"
              placeholder="Digite seu usuário"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full h-10 rounded border border-slate-300 px-3 text-sm text-[#0C1726] focus:outline-none focus:border-[#0C1726] focus:ring-1 focus:ring-[#0C1726]"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 inline-flex items-center justify-center gap-2 rounded bg-[#0C1726] hover:bg-[#16263d] text-white font-semibold text-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? 'Autenticando...' : 'Entrar no painel'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <Link href="/" className="hover:text-[#0C1726] transition-colors">
            ← Portal público de consulta
          </Link>
          <span className="font-mono text-[11px] text-slate-400">
            AR · CL · CO · MX
          </span>
        </div>
      </div>
    </div>
  );
}
