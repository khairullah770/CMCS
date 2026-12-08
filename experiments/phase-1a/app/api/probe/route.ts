import bcrypt from "bcryptjs";
import { z } from "zod";
import { phase1aAdminId } from "../../../lib/auth";
import { prisma } from "../../../lib/db";

const requestSchema = z.object({
  password: z.string().min(12),
});

const employeeId = "CHN-TST-998";
const adminEmployeeId = "CHN-TST-997";
const employeeIdForAdmin = phase1aAdminId;
const employeeIdForProbe = "22222222-2222-4222-8222-222222222222";

export async function POST(request: Request) {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.PHASE1A_ALLOW_PROBES !== "true"
  ) {
    return new Response(null, { status: 404 });
  }

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json(
      { error: "Password must contain at least 12 characters." },
      { status: 400 },
    );
  }

  const role = await prisma.roles.upsert({
    where: { name: "Phase 1A Test Role" },
    create: { name: "Phase 1A Test Role" },
    update: {},
  });
  const department = await prisma.departments.upsert({
    where: { code: "P1A" },
    create: { name: "Phase 1A Test Department", code: "P1A" },
    update: {},
  });
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const now = new Date();
  const seedUsers = [
    {
      id: employeeIdForAdmin,
      employee_id: adminEmployeeId,
      email: "phase1a-admin@example.test",
      first_name: "Phase",
      last_name: "Admin",
    },
    {
      id: employeeIdForProbe,
      employee_id: employeeId,
      email: "phase1a-employee@example.test",
      first_name: "Phase",
      last_name: "Employee",
    },
  ];

  for (const user of seedUsers) {
    const userData = {
      ...user,
      password_hash: passwordHash,
      auth_name: `${user.first_name} ${user.last_name}`,
      email_verified: false,
      role_id: role.id,
      department_id: department.id,
      joining_date: new Date("2020-01-01T00:00:00.000Z"),
    };

    await prisma.users.upsert({
      where: { id: user.id },
      create: userData,
      update: userData,
    });

    await prisma.auth_accounts.upsert({
      where: {
        provider_id_account_id: {
          provider_id: "credential",
          account_id: user.id,
        },
      },
      create: {
        id: crypto.randomUUID(),
        provider_id: "credential",
        account_id: user.id,
        user_id: user.id,
        password: passwordHash,
        created_at: now,
        updated_at: now,
      },
      update: {
        password: passwordHash,
        updated_at: now,
      },
    });
  }

  const clientName = `Phase 1A Prisma CRUD ${crypto.randomUUID()}`;
  const createdClient = await prisma.clients.create({
    data: { name: clientName },
  });
  const readClient = await prisma.clients.findUnique({
    where: { id: createdClient.id },
  });
  const clientCrudPassed =
    readClient?.name === clientName &&
    readClient.client_id.startsWith(`CLT-${new Date().getFullYear()}-`);
  await prisma.clients.delete({ where: { id: createdClient.id } });

  const audit = await prisma.audit_logs.create({
    data: {
      action: "phase1a.prisma.crud",
      ip_address: "127.0.0.1",
      details: { fixture: "disposable", schema: "legacy" },
    },
  });
  const readAudit = await prisma.audit_logs.findUnique({
    where: { id: audit.id },
  });
  const auditCrudPassed =
    readAudit?.ip_address === "127.0.0.1" &&
    (readAudit.details as { fixture?: string } | null)?.fixture ===
      "disposable";
  await prisma.audit_logs.delete({ where: { id: audit.id } });

  if (!clientCrudPassed || !auditCrudPassed) {
    throw new Error("Prisma PostgreSQL CRUD verification failed.");
  }

  return Response.json({
    prismaClientCrud: clientCrudPassed,
    prismaInetJsonCrud: auditCrudPassed,
    employeeId,
    adminEmployeeId,
  });
}
