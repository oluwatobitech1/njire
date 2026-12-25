import { randomUUID } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { withWorkspace, type Tx } from "@/db";
import { bankAccounts, contacts, deliveryZones, memberships, products, subscriptions, workspaces } from "@/db/schema";
import { encrypt } from "@/lib/encryption";
import { parseNaira, parsePhone } from "@/lib/format";
import { audit } from "./audit";
import { discountLimitSchema, moneyRulesSchema } from "./rules";

// Form fields arrive as text. These schemas check them and turn them into safe values.
export const text = (label: string, max = 100) => z.string().trim().min(1, `Enter ${label}`).max(max, `Use ${max} characters or fewer`);
export const optionalText = (max = 500) => z.string().trim().max(max, `Use ${max} characters or fewer`).default("");
export const naira = (label: string) =>
  z.string().transform((value, ctx) => {
    const kobo = parseNaira(value);
    if (kobo !== null) return kobo;
    ctx.addIssue({ code: "custom", message: value.trim() ? "Enter an amount like 40,000" : `Enter ${label}` });
    return z.NEVER;
  });
const phone = z.string().transform((value, ctx) => {
  const number = parsePhone(value);
  if (number) return number;
  ctx.addIssue({ code: "custom", message: "Enter a phone number like 0803 123 4567" });
  return z.NEVER;
});

export const categories = ["Fashion", "Beauty", "Gadgets", "Food", "Home goods", "Courses", "Property", "Other"] as const;
export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export const newBusinessSchema = z.object({
  name: text("your business name"),
  category: z.enum(categories, "Choose a category"),
  city: text("your city"),
});

export async function createWorkspace(userId: string, input: z.output<typeof newBusinessSchema>) {
  const id = randomUUID();
  await withWorkspace(id, async (tx) => {
    await tx.insert(workspaces).values({ id, ...input });
    await tx.insert(memberships).values({ workspaceId: id, userId, role: "owner" });
    await tx.insert(subscriptions).values({ workspaceId: id });
    await audit(tx, { workspaceId: id, actor: `user:${userId}`, action: "workspace.created", target: id });
  });
  return id;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const openingHoursSchema = z.partialRecord(z.enum(days), z.object({ open: time, close: time }));
export type OpeningHours = z.infer<typeof openingHoursSchema>;

export const profileSchema = newBusinessSchema.extend({ address: optionalText(200) });

/** Reads "Monday.open" style fields. A day with no times is closed. */
export function readOpeningHours(form: Record<string, string>) {
  const hours: OpeningHours = {};
  const errors: Record<string, string> = {};
  for (const day of days) {
    const [open, close] = [form[`${day}.open`] ?? "", form[`${day}.close`] ?? ""];
    if (!open && !close) continue;
    if (!time.safeParse(open).success || !time.safeParse(close).success) errors[day] = "Enter both times, or leave both empty";
    else if (open === close) errors[day] = "Opening and closing times cannot match";
    else hours[day] = { open, close };
  }
  return { hours, errors };
}

export async function saveProfile(tx: Tx, workspaceId: string, input: z.output<typeof profileSchema>, openingHours: OpeningHours) {
  await tx.update(workspaces).set({ ...input, openingHours }).where(eq(workspaces.id, workspaceId));
}

export const zoneSchema = z.object({ name: text("an area"), fee: naira("the delivery fee"), deliveryTime: optionalText(60) });

export async function addZone(tx: Tx, workspaceId: string, { name, fee, deliveryTime }: z.output<typeof zoneSchema>) {
  await tx
    .insert(deliveryZones)
    .values({ workspaceId, name, feeKobo: fee, deliveryTime })
    .onConflictDoUpdate({ target: [deliveryZones.workspaceId, deliveryZones.name], set: { feeKobo: fee, deliveryTime } });
}

export const contactSchema = z.object({
  purpose: z.enum(["approval", "fulfilment"], "Choose what they do"),
  name: text("their name"),
  phone,
});

export async function addContact(tx: Tx, workspaceId: string, actor: string, input: z.output<typeof contactSchema>) {
  const same = and(eq(contacts.purpose, input.purpose), eq(contacts.phone, input.phone));
  const [existing] = await tx.select({ id: contacts.id }).from(contacts).where(same);
  if (existing) return void (await tx.update(contacts).set({ name: input.name }).where(eq(contacts.id, existing.id)));
  const [added] = await tx.insert(contacts).values({ workspaceId, ...input }).returning({ id: contacts.id });
  await audit(tx, { workspaceId, actor, action: `contact.${input.purpose}_added`, target: added.id });
}

export async function removeContact(tx: Tx, workspaceId: string, actor: string, id: string) {
  const [gone] = await tx.delete(contacts).where(eq(contacts.id, id)).returning();
  if (gone) await audit(tx, { workspaceId, actor, action: `contact.${gone.purpose}_removed`, target: id });
}

export const discountSchema = z
  .object({ type: z.enum(["percent", "amount"]), value: z.string().trim().min(1, "Enter a limit, or 0 for no discounts") })
  .transform(({ type, value }, ctx) => {
    if (type === "amount") {
      const kobo = parseNaira(value);
      if (kobo !== null) return { type, kobo } as const;
    } else if (/^\d{1,3}(\.\d{1,2})?%?$/.test(value)) {
      const basisPoints = Math.round(parseFloat(value) * 100);
      if (basisPoints <= 10_000) return { type, basisPoints } as const;
    }
    ctx.addIssue({ code: "custom", path: ["value"], message: type === "amount" ? "Enter an amount like 2,000" : "Enter a percentage from 0 to 100" });
    return z.NEVER;
  })
  .pipe(discountLimitSchema);

export async function saveDiscountLimit(tx: Tx, workspaceId: string, actor: string, discountLimit: z.infer<typeof discountLimitSchema>) {
  const [row] = await tx.select({ rules: workspaces.moneyRules }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
  const rules = moneyRulesSchema.parse({ ...(row.rules as object), discountLimit });
  await tx.update(workspaces).set({ moneyRules: rules }).where(eq(workspaces.id, workspaceId));
  await audit(tx, { workspaceId, actor, action: "money.discount_limit_changed", target: workspaceId, details: { discountLimit } });
}

export const bankSchema = z.object({
  bankName: text("the bank name", 60),
  accountName: text("the account name"),
  accountNumber: z.string().transform((v) => v.replace(/\s/g, "")).pipe(z.string().regex(/^\d{10}$/, "Enter the 10-digit account number")),
});

export async function saveBankAccount(tx: Tx, workspaceId: string, actor: string, input: z.output<typeof bankSchema>) {
  const values = {
    detailsEncrypted: encrypt(JSON.stringify(input), { workspaceId, purpose: "bank_account" }),
    lastFour: input.accountNumber.slice(-4),
  };
  await tx.insert(bankAccounts).values({ workspaceId, ...values }).onConflictDoUpdate({ target: bankAccounts.workspaceId, set: values });
  // Only the last four digits are logged.
  await audit(tx, { workspaceId, actor, action: "money.bank_account_changed", target: workspaceId, details: { lastFour: values.lastFour } });
}

/** What is still needed before the agent can sell. */
export async function setupProgress(tx: Tx, workspaceId: string) {
  const number = async (query: Promise<{ n: number }[]>) => (await query)[0].n;
  const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId));
  const people = await tx.select({ purpose: contacts.purpose }).from(contacts);
  return {
    workspace,
    done: {
      profile: Boolean(workspace.address) && Object.keys(workspace.openingHours as object).length > 0,
      products: (await number(tx.select({ n: count() }).from(products).where(eq(products.active, true)))) > 0,
      delivery: (await number(tx.select({ n: count() }).from(deliveryZones))) > 0,
      people: ["approval", "fulfilment"].every((purpose) => people.some((p) => p.purpose === purpose)),
      money: "discountLimit" in (workspace.moneyRules as object) && (await number(tx.select({ n: count() }).from(bankAccounts))) > 0,
    },
  };
}
