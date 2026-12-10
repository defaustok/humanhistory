/**
 * better-auth's models on the tables Go owns (server/internal/store/migrations/00002_glyphier.sql):
 * every camelCase field better-auth uses, mapped to its snake_case column.
 */

export const USER_MODEL = {
  modelName: "users",
  fields: {
    emailVerified: "email_verified",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
} as const;

export const SESSION_MODEL = {
  modelName: "session",
  fields: {
    userId: "user_id",
    expiresAt: "expires_at",
    ipAddress: "ip_address",
    userAgent: "user_agent",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
} as const;

export const ACCOUNT_MODEL = {
  modelName: "account",
  fields: {
    userId: "user_id",
    accountId: "account_id",
    providerId: "provider_id",
    accessToken: "access_token",
    refreshToken: "refresh_token",
    idToken: "id_token",
    accessTokenExpiresAt: "access_token_expires_at",
    refreshTokenExpiresAt: "refresh_token_expires_at",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
} as const;

export const VERIFICATION_MODEL = {
  modelName: "verification",
  fields: {
    expiresAt: "expires_at",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
} as const;
