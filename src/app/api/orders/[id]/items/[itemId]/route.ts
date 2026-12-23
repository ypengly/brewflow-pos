import { route } from '@/lib/api';
import { removeItem } from '@/lib/services/orders';
export const DELETE = route({ perm: 'order.create' }, (c) => removeItem(c, c.params.id, c.params.itemId));
