import { route } from '@/lib/api';
import { loadReport, rangeFromQuery } from '@/lib/services/reporting';
export const GET = route({ perm: 'report.branch' }, (c) => { const sp = new URL(c.req.url).searchParams; const { from, to } = rangeFromQuery(sp); return loadReport(c, from, to, sp.get('all') === '1'); });
