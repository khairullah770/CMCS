import bcrypt from "bcryptjs";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth";
import { admin, username } from "better-auth/plugins";
import { prisma } from "./db";

const secret = process.env.PHASE1A_TEST_SECRET;
if (!secret) {
  throw new Error("PHASE1A_TEST_SECRET must be set for this isolated fixture.");
}

export const phase1aAdminId = "11111111-1111-4111-8111-111111111111";

export const auth = betterAuth({
  appName: "CMCS Phase 1A",
  baseURL: "http://127.0.0.1:3111",
  secret,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    transaction: true,
  }),
  user: {
    modelName: "users",
    fields: {
      name: "auth_name",
      emailVerified: "email_verified",
      image: "photo_url",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    additionalFields: {
      firstName: {
        type: "string",
        required: true,
        fieldName: "first_name",
      },
      lastName: {
        type: "string",
        required: true,
        fieldName: "last_name",
      },
      roleId: {
        type: "string",
        required: true,
        fieldName: "role_id",
      },
      departmentId: {
        type: "string",
        required: true,
        fieldName: "department_id",
      },
      joiningDate: {
        type: "date",
        required: true,
        fieldName: "joining_date",
      },
    },
  },
  session: {
    modelName: "auth_sessions",
    fields: {
      expiresAt: "expires_at",
      token: "token",
      createdAt: "created_at",
      updatedAt: "updated_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      userId: "user_id",
      impersonatedBy: "impersonated_by",
    },
  },
  account: {
    modelName: "auth_accounts",
    fields: {
      accountId: "account_id",
      providerId: "provider_id",
      userId: "user_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      idToken: "id_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  verification: {
    modelName: "auth_verifications",
    fields: {
      identifier: "identifier",
      expiresAt: "expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  emailAndPassword: {
    enabled: true,
    password: {
      hash: (password) => bcrypt.hash(password, 10),
      verify: ({ hash, password }) => bcrypt.compare(password, hash),
    },
  },
  advanced: {
    database: {
      generateId: "uuid",
    },
  },
  plugins: [
    username({
      displayUsername: false,
      usernameNormalization: false,
      usernameValidator: (value) => /^CHN-[A-Z]+-[0-9]{3}$/.test(value),
      schema: {
        user: {
          fields: {
            username: "employee_id",
          },
        },
      },
    }),
    admin({
      adminUserIds: [phase1aAdminId],
      defaultRole: "user",
      adminRoles: ["admin"],
      schema: {
        user: {
          fields: {
            role: "role",
            banned: "banned",
            banReason: "ban_reason",
            banExpires: "ban_expires",
          },
        },
        session: {
          fields: {
            impersonatedBy: "impersonated_by",
          },
        },
      },
    }),
  ],
});
