'use client';
import { useParams } from 'next/navigation';
import { useFetch } from '@/lib/client';
import Receipt from '@/components/Receipt';
export default function Page() { const { token } = useParams<{ token: string }>(); const { data, error } = useFetch<any>(`/api/public/receipt/${token}`); return error ? <div className="p-8 text-red-600">{error}</div> : data ? <Receipt r={data} /> : <div className="p-8 muted">Loading…</div>; }
