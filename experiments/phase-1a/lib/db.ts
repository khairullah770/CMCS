import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString =
  "postgresql://cmcs_phase1a@127.0.0.1:55432/cmcs_phase1a?sslmode=disable";
const globalForPrisma = globalThis as typeof globalThis & {
  phase1aPrisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.phase1aPrisma ??
  new PrismaClient({
    adapter: new PrismaPg(connectionString),
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.phase1aPrisma = prisma;
}
