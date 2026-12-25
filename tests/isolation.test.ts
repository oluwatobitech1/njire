import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, databaseIsSafe, NotAMemberError, resolveChannel, withMember, withUser, withWorkspace } from "@/db";
import * as t from "@/db/schema";
import { createBusiness, databaseError } from "./helpers";

type Business = Awaited<ReturnType<typeof createBusiness>>;
let ada: Business;
let bola: Business;

beforeAll(async () => {
  ada = await createBusiness("Ada Fashion");
  bola = await createBusiness("Bola Gadgets");
});
afterAll(closePool);

describe("data separation between businesses", () => {
  it("shows a business only its own rows, even when the query has no filter", async () => {
    const rows = await withWorkspace(ada.workspaceId, (tx) => tx.select().from(t.products));
    expect(rows.map((r) => r.id)).toEqual([ada.product.id]);
  });

  it("cannot read, change or delete another business's row by ID", async () => {
    await withWorkspace(ada.workspaceId, async (tx) => {
      const target = eq(t.products.id, bola.product.id);
      expect(await tx.select().from(t.products).where(target)).toEqual([]);
      expect(await tx.update(t.products).set({ name: "Hacked" }).where(target).returning()).toEqual([]);
      expect(await tx.delete(t.products).where(target).returning()).toEqual([]);
    });
    const [safe] = await withWorkspace(bola.workspaceId, (tx) => tx.select().from(t.products));
    expect(safe.name).toBe("Green gown");
  });

  it("cannot create a row for another business", async () => {
    const attempt = withWorkspace(ada.workspaceId, (tx) =>
      tx.insert(t.customers).values({ workspaceId: bola.workspaceId, name: "Intruder" }),
    );
    expect(await databaseError(attempt)).toMatch(/row-level security/);
  });

  it("cannot link its own row to another business's record", async () => {
    const attempt = withWorkspace(ada.workspaceId, (tx) =>
      tx.insert(t.conversations).values({
        workspaceId: ada.workspaceId,
        customerId: bola.customer.id,
        channelId: ada.channel.id,
      }),
    );
    expect(await databaseError(attempt)).toMatch(/foreign key/);
  });

  it("shows nothing when no business is in context", async () => {
    const rows = await withUser(randomUUID(), (tx) => tx.select().from(t.products));
    expect(rows).toEqual([]);
  });

  it("does not leak context between requests that share connections", async () => {
    const results = await Promise.all(
      Array.from({ length: 60 }, (_, i) => {
        const business = i % 2 ? ada : bola;
        return withWorkspace(business.workspaceId, async (tx) => {
          await tx.execute(sql`SELECT pg_sleep(0.005)`);
          const rows = await tx.select().from(t.products);
          return rows.length === 1 && rows[0].workspaceId === business.workspaceId;
        });
      }),
    );
    expect(results.every(Boolean)).toBe(true);
  });

  it("protects every table in the database", async () => {
    const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await owner.connect();
    const { rows } = await owner.query(
      `SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND relkind = 'r'
         AND (NOT relrowsecurity OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid))`,
    );
    await owner.end();
    expect(rows).toEqual([]);
  });

  it("runs the app with a limited database role", async () => {
    expect(await databaseIsSafe()).toBe(true);
  });
});

describe("membership", () => {
  it("lets members in with their role and keeps everyone else out", async () => {
    const userId = randomUUID();
    await withUser(userId, (tx) => tx.insert(t.users).values({ id: userId, email: `${userId}@example.com` }));
    await withWorkspace(ada.workspaceId, (tx) =>
      tx.insert(t.memberships).values({ workspaceId: ada.workspaceId, userId, role: "staff" }),
    );

    expect(await withMember({ userId, workspaceId: ada.workspaceId }, async (_tx, role) => role)).toBe("staff");
    await expect(withMember({ userId, workspaceId: bola.workspaceId }, async () => "in")).rejects.toThrow(NotAMemberError);

    const mine = await withUser(userId, (tx) => tx.select().from(t.workspaces));
    expect(mine.map((w) => w.name)).toEqual(["Ada Fashion"]);
  });
});

describe("incoming webhooks", () => {
  it("finds the right business from a channel ID", async () => {
    expect(await resolveChannel("whatsapp", bola.externalId)).toEqual({
      workspaceId: bola.workspaceId,
      channelId: bola.channel.id,
    });
    expect(await resolveChannel("whatsapp", "unknown")).toBeNull();
  });

  it("stores a repeated event once", async () => {
    const event = { workspaceId: ada.workspaceId, provider: "paystack", eventId: "evt_1", payload: {} };
    const save = () =>
      withWorkspace(ada.workspaceId, (tx) => tx.insert(t.webhookEvents).values(event).onConflictDoNothing().returning());
    expect(await save()).toHaveLength(1);
    expect(await save()).toHaveLength(0);
  });
});
