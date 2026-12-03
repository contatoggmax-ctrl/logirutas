'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Palette, ShieldCheck, MessageSquare, Mail, Send, HelpCircle, Upload, Trash2, Box } from 'lucide-react';
import { EmailWorkspaceConfig } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

async function compressLogoToDataUri(file: File): Promise<string> {
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao ler SVG'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido'));
      img.onload = () => {
        const maxDim = 420;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas não suportado'));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Auto-trim empty transparent OR solid white borders so the logo fills header height cleanly
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const cornerWhite = data[0] > 240 && data[1] > 240 && data[2] > 240 && data[3] > 240;
        let minX = width, minY = height, maxX = -1, maxY = -1;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const alpha = data[idx + 3];
            const isBlank =
              alpha <= 10 || (cornerWhite && r > 242 && g > 242 && b > 242);
            if (!isBlank) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX >= minX && maxY >= minY) {
          const pad = 2;
          const sx = Math.max(0, minX - pad);
          const sy = Math.max(0, minY - pad);
          const trimW = Math.min(width - sx, maxX - minX + 1 + pad * 2);
          const trimH = Math.min(height - sy, maxY - minY + 1 + pad * 2);
          const trimmed = document.createElement('canvas');
          trimmed.width = trimW;
          trimmed.height = trimH;
          const tCtx = trimmed.getContext('2d');
          if (tCtx) {
            tCtx.drawImage(canvas, sx, sy, trimW, trimH, 0, 0, trimW, trimH);
            resolve(trimmed.toDataURL('image/webp', 0.92));
            return;
          }
        }

        resolve(canvas.toDataURL('image/webp', 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const DEFAULT_EMAIL_STATE: EmailWorkspaceConfig = {
  enabled: false,
  smtpHost: 'smtp.gmail.com',
  smtpPort: 465,
  workspaceEmail: '',
  appPassword: '',
  senderName: '',
  bccEmail: '',
  triggers: {
    onShipmentCreated: true,
    onTransitAndPartner: true,
    onOutForDelivery: true,
    onAbsentRetry: true,
    onDelivered: true,
    onRefundUpdate: true
  }
};

export default function AdminConfiguracoesPage() {
  const { toast } = useToast();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [showWorkspaceGuide, setShowWorkspaceGuide] = useState(false);
  const [testDestination, setTestDestination] = useState('');

  const [brandName, setBrandName] = useState('');
  const [brandSubtitleEs, setBrandSubtitleEs] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0f172a');
  const [logoUrl, setLogoUrl] = useState('');
  const [supportWhatsapp, setSupportWhatsapp] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [messageTemplateEs, setMessageTemplateEs] = useState('');
  const [emailConfig, setEmailConfig] = useState<EmailWorkspaceConfig>(DEFAULT_EMAIL_STATE);

  const [adminEmail, setAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/admin/settings');
        const data = await res.json();
        if (res.ok && data.settings) {
          const s = data.settings;
          setBrandName(s.brandName);
          setBrandSubtitleEs(s.brandSubtitleEs);
          setPublicBaseUrl(s.publicBaseUrl || '');
          setPrimaryColor(s.primaryColor || '#0f172a');
          setLogoUrl(s.logoUrl || '');
          setSupportWhatsapp(s.supportWhatsapp || '');
          setSupportEmail(s.supportEmail || '');
          setMessageTemplateEs(s.messageTemplateEs || '');
          if (s.emailConfig) {
            setEmailConfig({
              ...DEFAULT_EMAIL_STATE,
              ...s.emailConfig,
              triggers: {
                ...DEFAULT_EMAIL_STATE.triggers,
                ...(s.emailConfig.triggers || {})
              }
            });
            if (s.emailConfig.workspaceEmail) {
              setTestDestination(s.emailConfig.workspaceEmail);
            }
          }
        }
        if (data.admin?.email) setAdminEmail(data.admin.email);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUri = await compressLogoToDataUri(file);
      setLogoUrl(dataUri);
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: dataUri })
      });
      if (res.ok) {
        router.refresh();
        toast('Logo enviada e salva automaticamente no portal!', 'success');
      } else {
        toast('Logo carregada. Clique em Salvar para aplicar.', 'info');
      }
    } catch {
      toast('Não foi possível processar o arquivo da logo.', 'error');
    }
  };

  const handleRestoreOfficialLogo = async () => {
    setLogoUrl('/logo-logirutas.png');
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logoUrl: '/logo-logirutas.png' })
    });
    if (res.ok) {
      router.refresh();
      toast('Logo oficial LogiRutas restaurada e aplicada!', 'success');
    }
  };

  const handleRemoveLogo = async () => {
    setLogoUrl('');
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logoUrl: '__NONE__' })
    });
    if (res.ok) {
      router.refresh();
      toast('Logo removida.', 'info');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName,
          brandSubtitleEs,
          publicBaseUrl,
          primaryColor,
          logoUrl,
          supportWhatsapp,
          supportEmail,
          messageTemplateEs,
          emailConfig,
          newAdminEmail: adminEmail,
          newAdminPassword: newAdminPassword || undefined
        })
      });
      const data = await res.json();
      if (res.ok) {
        setNewAdminPassword('');
        router.refresh();
        toast('Configurações salvas e aplicadas ao sistema!', 'success');
      } else {
        toast(data.error || 'Erro ao salvar configurações.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await fetch('/api/admin/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailConfig,
          toEmail: testDestination || emailConfig.workspaceEmail,
          brandName
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast('E-mail de teste enviado com sucesso pelo Google Workspace!', 'success');
      } else {
        toast(data.error || 'Falha ao enviar teste SMTP.', 'error');
      }
    } finally {
      setTestingEmail(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">Carregando configurações...</div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
          Configurações Gerais, Marca & E-mails Google Workspace
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure a identidade da transportadora, disparos automáticos na Caixa Principal via Google Workspace e credenciais de acesso.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {/* Google Workspace Transactional Email Section */}
        <section className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-semibold text-sm text-slate-900">
                  Disparo Automático de E-mails — Google Workspace Oficial
                </h2>
                <p className="text-xs text-slate-500">
                  Envia direto pelos servidores oficiais do Google (até 2.000/dia por conta, zero IP de spam).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowWorkspaceGuide((v) => !v)}
                className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {showWorkspaceGuide ? 'Ocultar passo a passo' : 'Como pegar a Senha de App (1 min)'}
              </button>

              <label className="inline-flex items-center gap-2 rounded-md bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailConfig.enabled}
                  onChange={(e) =>
                    setEmailConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="rounded border-slate-400"
                />
                <span>{emailConfig.enabled ? 'Envios Ativos' : 'Ativar Envios'}</span>
              </label>
            </div>
          </div>

          {showWorkspaceGuide && (
            <div className="rounded-md bg-slate-900 text-slate-200 p-4 text-xs space-y-2 leading-relaxed">
              <p className="font-semibold text-white">
                Como conectar sua conta Google Workspace (@seudominio.com) em 60 segundos:
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Entre na conta Google do seu domínio (ex: <code className="text-emerald-300">notificaciones@seudominio.com</code>) e ative a <strong>Verificação em duas etapas</strong> em <code className="text-slate-300">myaccount.google.com/security</code>.
                </li>
                <li>
                  Acesse <code className="text-emerald-300">myaccount.google.com/apppasswords</code> (<strong>Senhas de app</strong>), digite o nome <em>&ldquo;Sistema de Rastreio&rdquo;</em> e clique em <strong>Criar</strong>.
                </li>
                <li>
                  Copie a chave gerada de <strong>16 letras</strong> e cole no campo <strong>Senha de App</strong> abaixo. Pronto!
                </li>
              </ol>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pb-1">
            <span className="text-xs font-medium text-slate-600">Servidor de envio:</span>
            <button
              type="button"
              onClick={() =>
                setEmailConfig((prev) => ({
                  ...prev,
                  smtpHost: 'smtp.gmail.com',
                  smtpPort: 465
                }))
              }
              className={`px-3 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                emailConfig.smtpHost === 'smtp.gmail.com'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Google Workspace / Gmail (smtp.gmail.com)
            </button>
            <button
              type="button"
              onClick={() =>
                setEmailConfig((prev) => ({
                  ...prev,
                  smtpHost: 'smtp.hostinger.com',
                  smtpPort: 465
                }))
              }
              className={`px-3 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                emailConfig.smtpHost === 'smtp.hostinger.com'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Hostinger E-mail Empresarial (smtp.hostinger.com)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail Remetente ({emailConfig.smtpHost === 'smtp.hostinger.com' ? 'Conta Hostinger' : 'Google Workspace'})
              </label>
              <input
                type="email"
                value={emailConfig.workspaceEmail}
                onChange={(e) =>
                  setEmailConfig((prev) => ({ ...prev, workspaceEmail: e.target.value }))
                }
                placeholder="notificaciones@logirutas.com"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {emailConfig.smtpHost === 'smtp.hostinger.com'
                  ? 'Senha da Caixa de E-mail na Hostinger'
                  : 'Senha de App do Google (16 caracteres)'}
              </label>
              <input
                type="password"
                value={emailConfig.appPassword}
                onChange={(e) =>
                  setEmailConfig((prev) => ({ ...prev, appPassword: e.target.value }))
                }
                placeholder="xxxx xxxx xxxx xxxx"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome Exibido no &ldquo;De:&rdquo; (Ex: Mochidad ou Nome da Transportadora)
              </label>
              <input
                type="text"
                value={emailConfig.senderName}
                onChange={(e) =>
                  setEmailConfig((prev) => ({ ...prev, senderName: e.target.value }))
                }
                placeholder="Ex: Mochidad / Andes & Latam Cargo"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Enviar Cco (Cópia Oculta) para (Opcional)
              </label>
              <input
                type="email"
                value={emailConfig.bccEmail}
                onChange={(e) =>
                  setEmailConfig((prev) => ({ ...prev, bccEmail: e.target.value }))
                }
                placeholder="Opcional: receba cópia oculta dos envios"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs font-mono"
              />
            </div>
          </div>

          {/* Granular Triggers */}
          <div className="pt-2 space-y-2">
            <span className="text-xs font-semibold text-slate-800 block">
              Quais etapas enviam e-mail automático em Espanhol para o cliente:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {[
                { key: 'onShipmentCreated', label: 'Ao criar rastreio / aprovar código' },
                { key: 'onTransitAndPartner', label: 'Em trânsito & Transp. Parceira (+24h)' },
                { key: 'onOutForDelivery', label: 'Ao sair para entrega' },
                { key: 'onAbsentRetry', label: 'Ausente / Data da próxima tentativa' },
                { key: 'onDelivered', label: 'Confirmação de pedido entregue' },
                { key: 'onRefundUpdate', label: 'Atualizações e aprovação de reembolso' }
              ].map((item) => {
                const k = item.key as keyof EmailWorkspaceConfig['triggers'];
                return (
                  <label
                    key={k}
                    className="flex items-center gap-2 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={emailConfig.triggers[k]}
                      onChange={(e) =>
                        setEmailConfig((prev) => ({
                          ...prev,
                          triggers: { ...prev.triggers, [k]: e.target.checked }
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span className="text-slate-700 font-medium">{item.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 1-Click Test Sender */}
          <div className="rounded-md bg-slate-50 border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex-1 flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Testar envio para:
              </span>
              <input
                type="email"
                value={testDestination}
                onChange={(e) => setTestDestination(e.target.value)}
                placeholder="seu-email@gmail.com"
                className="flex-1 h-8 rounded border border-slate-300 bg-white px-2.5 text-xs font-mono"
              />
            </div>

            <button
              type="button"
              disabled={testingEmail}
              onClick={handleSendTestEmail}
              className="h-8 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold px-3.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {testingEmail ? 'Testando SMTP...' : 'Enviar E-mail de Teste'}
            </button>
          </div>
        </section>

        {/* Branding */}
        <section className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-slate-700" />
              <h2 className="font-semibold text-sm text-slate-900">
                Identidade do Portal Público (Espanhol)
              </h2>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="h-8 inline-flex items-center gap-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-3 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Identidade'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome da Transportadora / Marca *
              </label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                required
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                URL Pública do Portal (Domínio na Vercel)
              </label>
              <input
                type="text"
                value={publicBaseUrl}
                onChange={(e) => setPublicBaseUrl(e.target.value)}
                placeholder="https://rastreio.seudominio.com"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Subtítulo na Página Inicial (Espanhol)
            </label>
            <input
              type="text"
              value={brandSubtitleEs}
              onChange={(e) => setBrandSubtitleEs(e.target.value)}
              className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cor Principal
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                />
                <input
                  type="text"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="flex-1 h-9 rounded-md border border-slate-300 px-3 text-xs font-mono"
                />
              </div>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Logo da Empresa (Envie do computador ou cole uma URL direta)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={logoUrl.startsWith('data:') ? 'Imagem carregada do computador (pronta para salvar)' : logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  readOnly={logoUrl.startsWith('data:')}
                  placeholder="https://... ou clique em Subir Logo"
                  className="flex-1 min-w-[200px] h-9 rounded-md border border-slate-300 px-3 text-xs"
                />
                <label className="h-9 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  Subir Logo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {logoUrl !== '/logo-logirutas.png' && (
                  <button
                    type="button"
                    onClick={handleRestoreOfficialLogo}
                    className="h-9 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-2.5 text-xs font-medium text-slate-700 cursor-pointer shrink-0"
                    title="Usar logo oficial LogiRutas"
                  >
                    Logo LogiRutas
                  </button>
                )}
                {logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="h-9 inline-flex items-center gap-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 px-2.5 text-xs font-medium cursor-pointer"
                    title="Remover logo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-md bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-medium text-slate-500">Prévia no topo:</span>
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded px-3 py-1.5">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={brandName || 'Logo'}
                      className="h-10 w-auto max-w-[200px] object-contain drop-shadow-[0_1px_1px_rgba(15,23,42,0.14)]"
                    />
                  ) : (
                    <>
                      <div
                        style={{ backgroundColor: primaryColor || '#0f172a' }}
                        className="w-6 h-6 rounded flex items-center justify-center text-white"
                      >
                        <Box className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold text-slate-900">
                        {brandName || 'LogiRutas'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp de Suporte (com DDI)
              </label>
              <input
                type="text"
                value={supportWhatsapp}
                onChange={(e) => setSupportWhatsapp(e.target.value)}
                placeholder="+569..."
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail de Suporte Exibido ao Cliente
              </label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="atencion@seudominio.com"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
        </section>

        {/* Message Template */}
        <section className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-slate-700" />
            <h2 className="font-semibold text-sm text-slate-900">
              Template da Mensagem Rápida (WhatsApp / Cópia Manual)
            </h2>
          </div>
          <p className="text-[11px] text-slate-500">
            Variáveis: <code className="bg-slate-100 px-1 rounded">{'{nombre}'}</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">{'{producto}'}</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">{'{codigo}'}</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">{'{link}'}</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">{'{plazo}'}</code>,{' '}
            <code className="bg-slate-100 px-1 rounded">{'{marca}'}</code>
          </p>
          <textarea
            rows={4}
            value={messageTemplateEs}
            onChange={(e) => setMessageTemplateEs(e.target.value)}
            className="w-full rounded-md border border-slate-300 p-3 text-xs leading-relaxed"
          />
        </section>

        {/* Admin Credentials */}
        <section className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
            <h2 className="font-semibold text-sm text-slate-900">Credenciais de Acesso do Admin</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail de Login
              </label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nova Senha (deixe em branco para manter a atual)
              </label>
              <input
                type="password"
                value={newAdminPassword}
                onChange={(e) => setNewAdminPassword(e.target.value)}
                placeholder="Mínimo de 6 caracteres"
                className="w-full h-9 rounded-md border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="h-10 inline-flex items-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Salvando...' : 'Salvar Todas as Configurações'}
          </button>
        </div>
      </form>
    </div>
  );
}
