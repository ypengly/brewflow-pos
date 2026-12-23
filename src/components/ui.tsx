'use client';
import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '@/lib/store';

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={clsx('card pop w-full max-h-[92vh] overflow-auto', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--line)' }}><h3 className="font-bold text-lg">{title}</h3><button className="btn btn-ghost !p-2" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <div><label className="label">{label}</label>{children}</div>;
export const Stat = ({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: string; tone?: 'good' | 'bad' }) => (
  <div className="card p-4"><div className="label">{label}</div><div className={clsx('text-2xl font-extrabold', tone === 'good' && 'text-[color:var(--leaf)]', tone === 'bad' && 'text-red-600')}>{value}</div>{sub && <div className="text-xs muted mt-1">{sub}</div>}</div>
);
export const Page = ({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) => (
  <div className="p-4 md:p-6 max-w-[1400px] mx-auto"><div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1><div className="flex flex-wrap gap-2">{actions}</div></div>{children}</div>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="muted text-sm text-center py-10">{children}</div>;
export const Spinner = () => <div className="muted text-sm p-6 text-center animate-pulse">Loading…</div>;
export function Toasts() {
  const toasts = useUI((s) => s.toasts);
  return <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">{toasts.map((t) => <div key={t.id} className={clsx('pop rounded-xl px-4 py-3 text-sm font-semibold shadow-lg text-white', t.kind === 'err' ? 'bg-red-700' : 'bg-[color:var(--leaf)]')}>{t.msg}</div>)}</div>;
}
export const Tabs = ({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) => (
  <div className="flex gap-1 overflow-x-auto mb-4 p-1 card w-fit max-w-full">{tabs.map((t) => <button key={t.id} onClick={() => onChange(t.id)} className={clsx('btn !min-h-9 !py-1 border-0 whitespace-nowrap', value === t.id ? 'btn-primary' : 'btn-ghost')}>{t.label}</button>)}</div>
);
export const Badge = ({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' }) => (
  <span className={clsx('chip', tone === 'good' && '!bg-green-600/15 !text-green-700 dark:!text-green-400', tone === 'warn' && '!bg-amber-500/20 !text-amber-700 dark:!text-amber-400', tone === 'bad' && '!bg-red-600/15 !text-red-700 dark:!text-red-400')}>{children}</span>
);
export function PinPrompt({ open, onClose, onSubmit, reason }: { open: boolean; onClose: () => void; onSubmit: (pin: string) => void; reason: string }) {
  let pin = '';
  return <Modal open={open} onClose={onClose} title="Manager approval"><p className="text-sm muted mb-3">{reason}</p><input autoFocus type="password" inputMode="numeric" className="input mb-3" placeholder="Manager PIN" onChange={(e) => (pin = e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSubmit(pin)} /><button className="btn btn-primary w-full" onClick={() => onSubmit(pin)}>Approve</button></Modal>;
}
