'use client';
import { useParams } from 'next/navigation';
import { useFetch } from '@/lib/client';
import Receipt from '@/components/Receipt';
export default function Page() { const { id } = useParams<{ id: string }>(); const { data, error } = useFetch<any>(`/api/orders/${id}/receipt`); return error ? <div className="p-8 text-red-600">{error}</div> : data ? <Receipt r={data} /> : <div className="p-8 muted">Loading…</div>; }
