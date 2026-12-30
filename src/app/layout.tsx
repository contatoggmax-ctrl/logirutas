import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/ToastProvider';

export const metadata: Metadata = {
  metadataBase: new URL('https://www.logirutas.com'),
  title: 'LogiRutas — Rastreo y Transporte | Portal Oficial de Seguimiento',
  description:
    'Sistema oficial de trazabilidad postal, clasificación logística y seguimiento de envíos de última milla en Argentina, Chile, Colombia y México.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans bg-[#F4F5F7] text-[#0C1726] antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
