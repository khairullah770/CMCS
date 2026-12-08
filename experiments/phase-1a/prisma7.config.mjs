import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: "postgresql://cmcs_phase1a@127.0.0.1:55432/cmcs_phase1a?schema=public",
  },
});
