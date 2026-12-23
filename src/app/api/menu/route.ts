import { route } from '@/lib/api';
import { loadMenu } from '@/lib/services/menu';
export const GET = route({ perm: 'menu.read' }, (c) => loadMenu(c.businessId, c.branchId));
