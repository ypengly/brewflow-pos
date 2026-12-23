'use client';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { useFetch } from '@/lib/client';
import { Page } from '@/components/ui';
import ReportView from '@/components/ReportView';
export default function Dashboard() {
  const inv = useFetch<any>('/api/inventory', { poll: 60000 });
  return <Page title="Dashboard">
    {!!inv.data?.lowCount && <Link href="/inventory" className="card p-3 mb-4 flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400"><AlertTriangle size={18} />{inv.data.lowCount} ingredient(s) at or below reorder level. Review stock →</Link>}
    <ReportView compact /></Page>;
}
