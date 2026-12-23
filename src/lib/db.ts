import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Prisma runs in "client" engine mode with the node-postgres driver adapter: no native query-engine binary,
 * which keeps cold starts small and works on Vercel/serverless. Use a pooled DATABASE_URL in production.
 */
function make() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX ?? 10) });
  return new PrismaClient({ adapter });
}
const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? make();
if (process.env.NODE_ENV !== 'production') g.prisma = db;
export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
