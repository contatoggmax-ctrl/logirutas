import React from 'react';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/auth';
import { getPortalSettings } from '@/lib/db/queries';
import { AdminShell } from '@/components/admin/AdminShell';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const session = await getAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  const settings = await getPortalSettings();
  return (
    <AdminShell brandName={settings.brandName} logoUrl={settings.logoUrl}>
      {children}
    </AdminShell>
  );
}
