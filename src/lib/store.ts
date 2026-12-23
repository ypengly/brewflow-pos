'use client';
import { create } from 'zustand';
import type { Lang } from './i18n';

export interface Me { id: string; name: string; email: string; role: string; permissions: string[]; branches: { id: string; name: string }[]; branchId: string | null;
  business: { id: string; name: string; settings: { currency: string; khrRate: string; taxRate: string; taxInclusive: boolean; delayAlertMinutes: number; qrOrderingEnabled: boolean } | null } | null }
interface UI { me: Me | null; setMe: (m: Me | null) => void; branchId: string | null; setBranch: (id: string) => void; theme: 'light' | 'dark'; toggleTheme: () => void; lang: Lang; setLang: (l: Lang) => void; toasts: { id: number; msg: string; kind: 'ok' | 'err' }[]; toast: (msg: string, kind?: 'ok' | 'err') => void; sidebar: boolean; toggleSidebar: () => void }
const ls = (k: string, d: string) => (typeof window === 'undefined' ? d : localStorage.getItem(k) ?? d);
export const useUI = create<UI>((set, get) => ({
  me: null, setMe: (me) => set({ me }),
  branchId: ls('bf_branch', '') || null, setBranch: (id) => { localStorage.setItem('bf_branch', id); set({ branchId: id }); },
  theme: 'light', toggleTheme: () => { const t = get().theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('bf_theme', t); document.documentElement.classList.toggle('dark', t === 'dark'); set({ theme: t }); },
  lang: 'en', setLang: (l) => { localStorage.setItem('bf_lang', l); document.documentElement.lang = l; set({ lang: l }); },
  toasts: [], toast: (msg, kind = 'ok') => { const id = Date.now() + Math.random(); set((s) => ({ toasts: [...s.toasts, { id, msg, kind }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 4000); },
  sidebar: true, toggleSidebar: () => set((s) => ({ sidebar: !s.sidebar })),
}));
export const can = (me: Me | null, p: string) => !!me?.permissions.includes(p);
