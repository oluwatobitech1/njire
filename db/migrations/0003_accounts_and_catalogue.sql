-- Stage 2: sign-in tables, and what the setup screens need.

-- Used only by the sign-in library (src/lib/auth.ts). Column names follow that library.
CREATE SCHEMA auth;
CREATE TABLE auth."user" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" text NOT NULL, "email" text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL, "image" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth."session" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "expiresAt" timestamptz NOT NULL, "token" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text,
  "userId" uuid NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE);
CREATE TABLE auth."account" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" uuid NOT NULL REFERENCES auth."user" ("id") ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL);
CREATE TABLE auth."verification" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "identifier" text NOT NULL, "value" text NOT NULL,
  "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth."rateLimit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "key" text NOT NULL UNIQUE, "count" integer NOT NULL, "lastRequest" bigint NOT NULL);
CREATE INDEX ON auth."session" ("userId");
CREATE INDEX ON auth."account" ("userId");
CREATE INDEX ON auth."verification" ("identifier");
GRANT USAGE ON SCHEMA auth TO njire_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO njire_app;

-- A size that has been ordered cannot be deleted, so it is hidden instead.
ALTER TABLE product_variants ADD COLUMN active boolean NOT NULL DEFAULT true;
-- CSV imports match products by name.
CREATE UNIQUE INDEX products_name_unique ON products (workspace_id, lower(name));
-- A business has one bank account for transfers in v1.
CREATE UNIQUE INDEX bank_accounts_one ON bank_accounts (workspace_id);
