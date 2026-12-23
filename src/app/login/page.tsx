'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Coffee } from 'lucide-react';
import { api } from '@/lib/client';

function Form() {
  const sp = useSearchParams(); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/api/auth/login', { body: { email, password } }); window.location.href = sp.get('next') || '/'; } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <div className="min-h-screen grid place-items-center p-4" style={{ background: 'linear-gradient(135deg,#3d251a,#744a2b 60%,#25563f)' }}>
      <form onSubmit={submit} className="card w-full max-w-sm p-7 pop">
        <div className="flex items-center gap-3 mb-6"><div className="w-11 h-11 rounded-2xl grid place-items-center text-white" style={{ background: 'var(--accent)' }}><Coffee /></div><div><div className="font-extrabold text-xl">BrewFlow POS</div><div className="muted text-xs">Smart café management</div></div></div>
        <label className="label" htmlFor="e">Email</label><input id="e" className="input mb-3" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="p">Password</label><input id="p" className="input mb-4" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {err && <div className="text-sm text-red-600 mb-3" role="alert">{err}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
export default function Login() { return <Suspense><Form /></Suspense>; }
