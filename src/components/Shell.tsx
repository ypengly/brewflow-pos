'use client';
import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, ChefHat, Coffee, LayoutDashboard, LogOut, Menu as MenuIcon, Moon, Package, Receipt, Search, Settings, ShoppingBag, Sun, Table2, Users, UserCog, BarChart3, Wifi, WifiOff } from 'lucide-react';
import clsx from 'clsx';
import { api, useFetch, useT } from '@/lib/client';
import { can, useUI, Me } from '@/lib/store';
import { pendingCount } from '@/lib/offline';

const NAV = [
  { href: '/dashboard', key: 'dashboard', icon: LayoutDashboard, perm: 'report.branch' },
  { href: '/pos', key: 'pos', icon: ShoppingBag, perm: 'order.create' },
  { href: '/tables', key: 'tables', icon: Table2, perm: 'order.read' },
  { href: '/kds', key: 'kitchen', icon: ChefHat, perm: 'kds.view' },
  { href: '/orders', key: 'orders', icon: Receipt, perm: 'order.create' },
  { href: '/menu', key: 'menu', icon: Coffee, perm: 'menu.manage' },
  { href: '/inventory', key: 'inventory', icon: Package, perm: 'inventory.read' },
  { href: '/customers', key: 'customers', icon: Users, perm: 'customer.manage' },
  { href: '/reports', key: 'reports', icon: BarChart3, perm: 'report.branch' },
  { href: '/staff', key: 'staff', icon: UserCog, perm: 'shift.manage' },
  { href: '/settings', key: 'settings', icon: Settings, perm: 'branch.manage' },
];

export default function Shell({ children }: { children: ReactNode }) {
  const { me, setMe, branchId, setBranch, theme, toggleTheme, lang, setLang, sidebar, toggleSidebar } = useUI(); const t = useT();
  const path = usePathname(); const router = useRouter(); const [online, setOnline] = useState(true); const [pending, setPending] = useState(0); const [q, setQ] = useState(''); const [bell, setBell] = useState(false);
  const notes = useFetch<{ unread: number; items: { id: string; message: string; createdAt: string; read: boolean }[] }>(me ? '/api/notifications' : null, { poll: 20000 });
  useEffect(() => {
    api<Me & { branches: { id: string }[] }>('/api/auth/me').then((m) => { setMe(m); if (!branchId || !m.branches.some((b) => b.id === branchId)) if (m.branches[0]) setBranch(m.branches[0].id); }).catch(() => router.push('/login'));
    const th = localStorage.getItem('bf_theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); if (th === 'dark') useUI.setState({ theme: 'dark' });
    const l = localStorage.getItem('bf_lang'); if (l === 'km') useUI.setState({ lang: 'km' });
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    const on = () => setOnline(true); const off = () => setOnline(false); setOnline(navigator.onLine);
    addEventListener('online', on); addEventListener('offline', off);
    const i = setInterval(() => pendingCount().then(setPending).catch(() => {}), 3000);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); clearInterval(i); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!me) return <div className="min-h-screen grid place-items-center muted">Loading…</div>;
  const items = NAV.filter((n) => can(me, n.perm));
  const fullscreen = path === '/pos' || path === '/kds';
  const onSearch = (e: React.FormEvent) => { e.preventDefault(); if (q.trim()) router.push(`/orders?q=${encodeURIComponent(q.trim())}`); };
  return (
    <div className="min-h-screen flex">
      <aside className={clsx('no-print shrink-0 border-r transition-all duration-200 sticky top-0 h-screen overflow-y-auto z-30', sidebar ? 'w-56' : 'w-[68px]', 'hidden md:block')} style={{ borderColor: 'var(--line)', background: 'var(--card)' }}>
        <div className="flex items-center gap-2 p-4"><div className="w-9 h-9 rounded-xl grid place-items-center text-white shrink-0" style={{ background: 'var(--accent)' }}><Coffee size={18} /></div>{sidebar && <div className="font-extrabold">BrewFlow</div>}</div>
        <nav className="px-2 pb-4 space-y-1">{items.map((n) => <Link key={n.href} href={n.href} title={t(n.key)} className={clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold', path.startsWith(n.href) ? 'text-white' : 'hover:bg-black/5 dark:hover:bg-white/5')} style={path.startsWith(n.href) ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : undefined}><n.icon size={18} className="shrink-0" />{sidebar && t(n.key)}</Link>)}
          {me.role === 'SUPER_ADMIN' && <Link href="/platform" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold"><Settings size={18} />{sidebar && 'Platform'}</Link>}</nav>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-20 flex items-center gap-2 px-3 py-2 border-b backdrop-blur" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}>
          <button className="btn btn-ghost !p-2" onClick={toggleSidebar} aria-label="Toggle sidebar"><MenuIcon size={18} /></button>
          <form onSubmit={onSearch} className="relative flex-1 max-w-md"><Search size={16} className="absolute left-3 top-3 muted" /><input className="input !pl-9" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Global search" /></form>
          <div className="flex-1" />
          {me.branches.length > 0 && <select className="input !w-auto" value={branchId ?? ''} onChange={(e) => { setBranch(e.target.value); router.refresh(); }} aria-label="Branch">{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          <span title={online ? t('online') : t('offline')} className={clsx('flex items-center gap-1 text-xs font-semibold', online ? 'text-[color:var(--leaf)]' : 'text-red-600')}>{online ? <Wifi size={16} /> : <WifiOff size={16} />}{pending > 0 && <span className="chip">{pending} {t('pending_sync')}</span>}</span>
          <button className="btn btn-ghost !px-2 font-bold" onClick={() => setLang(lang === 'en' ? 'km' : 'en')} aria-label="Language">{lang === 'en' ? 'ខ្មែរ' : 'EN'}</button>
          <button className="btn btn-ghost !p-2" onClick={toggleTheme} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          <div className="relative"><button className="btn btn-ghost !p-2 relative" onClick={() => { setBell(!bell); if (!bell && notes.data?.unread) api('/api/notifications', { method: 'PATCH', body: {} }).then(notes.reload); }} aria-label="Notifications"><Bell size={18} />{!!notes.data?.unread && <span className="absolute -top-0.5 -right-0.5 bg-red-600 text-white text-[10px] rounded-full w-4 h-4 grid place-items-center">{notes.data.unread}</span>}</button>
            {bell && <div className="card absolute right-0 mt-2 w-80 max-h-96 overflow-auto p-2 shadow-xl pop">{notes.data?.items.length ? notes.data.items.map((n) => <div key={n.id} className="p-2 text-sm border-b last:border-0" style={{ borderColor: 'var(--line)' }}>{n.message}<div className="text-[11px] muted">{new Date(n.createdAt).toLocaleString()}</div></div>) : <div className="p-4 text-sm muted text-center">No notifications</div>}</div>}</div>
          <div className="hidden sm:block text-right leading-tight"><div className="text-sm font-bold">{me.name}</div><div className="text-[11px] muted">{me.role.replace('_', ' ')}</div></div>
          <button className="btn btn-ghost !p-2" aria-label={t('signout')} onClick={async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); window.location.href = '/login'; }}><LogOut size={18} /></button>
        </header>
        <main className={clsx('flex-1', fullscreen && 'overflow-hidden')}>{children}</main>
        <nav className="md:hidden no-print sticky bottom-0 z-30 flex overflow-x-auto border-t" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>{items.map((n) => <Link key={n.href} href={n.href} className={clsx('flex-1 min-w-[64px] flex flex-col items-center py-2 text-[10px] font-semibold', path.startsWith(n.href) ? 'text-[color:var(--accent)]' : 'muted')}><n.icon size={20} />{t(n.key)}</Link>)}</nav>
      </div>
    </div>
  );
}
