import { z } from 'zod';
import { money } from './schemas';

export const custBody = z.object({ name: z.string().min(1).max(100), phone: z.string().max(30).optional().or(z.literal('')), email: z.string().email().optional().or(z.literal('')), birthday: z.coerce.date().optional(), preferences: z.string().max(500).optional() });

export const groupBody = z.object({
  name: z.string().min(1).max(60), required: z.boolean().default(false), minSelect: z.coerce.number().int().min(0).default(0), maxSelect: z.coerce.number().int().min(1).default(1),
  modifiers: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().min(1).max(60), priceDelta: z.coerce.number().default(0), isDefault: z.boolean().optional(), active: z.boolean().optional(), ingredientId: z.string().uuid().nullish(), ingredientQty: z.coerce.number().nullish(), ingredientUnit: z.enum(['G', 'KG', 'ML', 'L', 'PCS']).nullish(), ingredientMultiplier: z.coerce.number().nullish() })).default([]),
}).refine((g) => g.minSelect <= g.maxSelect, 'minSelect cannot exceed maxSelect');

export const productBody = z.object({
  categoryId: z.string().uuid(), name: z.string().min(1).max(100), nameKm: z.string().max(100).optional(), sku: z.string().min(1).max(40), barcode: z.string().max(60).optional(),
  description: z.string().max(500).optional(), imageUrl: z.string().max(500).optional(), price: money, costPrice: money.optional(),
  station: z.enum(['BARISTA', 'KITCHEN', 'NONE']).default('BARISTA'), available: z.boolean().optional(), featured: z.boolean().optional(), seasonal: z.boolean().optional(),
  happyHourPrice: money.nullish(), happyHourStart: z.string().regex(/^\d{2}:\d{2}$/).nullish(), happyHourEnd: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
  variants: z.array(z.object({ name: z.string().min(1), priceDelta: z.coerce.number() })).optional(), modifierGroupIds: z.array(z.string().uuid()).optional(),
});

export const ingBody = z.object({ name: z.string().min(1).max(80), sku: z.string().max(40).optional(), unit: z.enum(['G', 'KG', 'ML', 'L', 'PCS']), kind: z.enum(['INGREDIENT', 'BEVERAGE', 'PACKAGING', 'PRODUCT']).default('INGREDIENT'), unitCost: z.coerce.number().min(0).default(0), reorderLevel: z.coerce.number().min(0).default(0), active: z.boolean().optional() });

export const orderInclude = { items: { include: { modifiers: true } }, payments: true, table: true, customer: true, user: { select: { name: true } }, refunds: true } as const;

export function stationFilter(role: string, asked: string | null) {
  if (role === 'BARISTA') return 'BARISTA'; if (role === 'KITCHEN') return 'KITCHEN';
  return asked === 'BARISTA' || asked === 'KITCHEN' ? asked : undefined;
}
