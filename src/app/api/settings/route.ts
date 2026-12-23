import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
export const GET = route({}, async (c) => db.businessSetting.findUnique({ where: { businessId: c.businessId } }));
export const PATCH = route({ perm: 'business.settings', body: z.object({
  currency: z.enum(['USD', 'KHR']).optional(), khrRate: z.coerce.number().min(1).optional(), taxRate: z.coerce.number().min(0).max(100).optional(), taxInclusive: z.boolean().optional(),
  timezone: z.string().optional(), language: z.enum(['en', 'km']).optional(), invoicePrefix: z.string().min(1).max(8).optional(), receiptHeader: z.string().max(300).optional(), receiptFooter: z.string().max(300).optional(),
  pointsPerUnit: z.coerce.number().min(0).optional(), pointValue: z.coerce.number().min(0).optional(), pointsExpiryDays: z.coerce.number().int().min(1).optional(),
  qrOrderingEnabled: z.boolean().optional(), qrRequireApproval: z.boolean().optional(), qrPayFirst: z.boolean().optional(), delayAlertMinutes: z.coerce.number().int().min(1).optional(),
  businessHours: z.record(z.string(), z.object({ open: z.string(), close: z.string() })).optional(),
}) }, async (c, b) => { const s = await db.businessSetting.update({ where: { businessId: c.businessId }, data: b }); await audit(c, 'settings.update', 'BusinessSetting', s.id, b); return s; });
