import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Toasts } from '@/components/ui';
export const metadata: Metadata = { title: 'BrewFlow POS', description: 'Smart café & coffee shop POS', manifest: '/manifest.webmanifest' };
export const viewport: Viewport = { themeColor: '#744a2b', width: 'device-width', initialScale: 1 };
const boot = `try{var t=localStorage.getItem('bf_theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');var l=localStorage.getItem('bf_lang');if(l)document.documentElement.lang=l}catch(e){}`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: boot }} /></head><body>{children}<Toasts /></body></html>;
}
