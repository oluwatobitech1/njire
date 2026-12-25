import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withMember, withUser, withWorkspace } from "@/db";
import * as t from "@/db/schema";
import { decrypt } from "@/lib/encryption";
import { koboToInput, parseNaira, parsePhone } from "@/lib/format";
import { importProducts, listProducts, productSchema, readProductsCsv, saveProduct } from "@/services/catalogue";
import { getMoneyRules } from "@/services/rules";
import * as setup from "@/services/setup";

afterAll(closePool);

describe("typed amounts and phone numbers", () => {
  it.each([["40,000", 4_000_000], ["₦40000", 4_000_000], ["NGN 1,250.50", 125_050], ["0", 0]])("reads %s", (typed, kobo) => {
    expect(parseNaira(typed)).toBe(kobo);
  });
  it.each(["", "abc", "-5", "40.000,00", "4,00", "1e5", "40k", "12.345"])("refuses to guess at '%s'", (typed) => {
    expect(parseNaira(typed)).toBeNull();
  });
  it("shows a saved amount in a form that reads back the same", () => {
    for (const kobo of [1, 99, 100, 125_050, 4_000_000]) expect(parseNaira(koboToInput(kobo))).toBe(kobo);
  });
  it("standardises Nigerian numbers", () => {
    for (const typed of ["0803 123 4567", "234 803 123 4567", "+234-803-123-4567"]) expect(parsePhone(typed)).toBe("+2348031234567");
    for (const typed of ["12345", "0203 123 4567", "+23480312345", "hello"]) expect(parsePhone(typed)).toBeNull();
  });
});

describe("a new business", () => {
  const userId = randomUUID();
  let workspaceId: string;
  const run = <T>(work: Parameters<typeof withWorkspace<T>>[1]) => withWorkspace(workspaceId, work);
  beforeAll(async () => {
    await withUser(userId, (tx) => tx.insert(t.users).values({ id: userId, email: `${userId}@example.com` }));
    workspaceId = await setup.createWorkspace(userId, { name: "Ada Fashion", category: "Fashion", city: "Lagos" });
  });

  it("belongs to the person who made it, with a trial", async () => {
    expect(await withMember({ userId, workspaceId }, async (_tx, role) => role)).toBe("owner");
    const [plan] = await run((tx) => tx.select().from(t.subscriptions));
    expect(plan.plan).toBe("trial");
  });

  it("gives no discounts until the owner sets a limit", async () => {
    expect((await run((tx) => getMoneyRules(tx, workspaceId))).discountLimit).toEqual({ type: "amount", kobo: 0 });
    await run((tx) => setup.saveDiscountLimit(tx, workspaceId, "test", setup.discountSchema.parse({ type: "percent", value: "7.5" })));
    expect((await run((tx) => getMoneyRules(tx, workspaceId))).discountLimit).toEqual({ type: "percent", basisPoints: 750 });
    for (const value of ["101", "-1", "five", ""]) expect(setup.discountSchema.safeParse({ type: "percent", value }).success).toBe(false);
  });

  it("stores bank details encrypted, and logs only the last four digits", async () => {
    const input = setup.bankSchema.parse({ bankName: "Example Bank", accountName: "Ada Fashion", accountNumber: "0123 456 789" });
    await run((tx) => setup.saveBankAccount(tx, workspaceId, "test", input));
    await run((tx) => setup.saveBankAccount(tx, workspaceId, "test", input));
    const [rows, log] = await run(async (tx) => [await tx.select().from(t.bankAccounts), await tx.select().from(t.auditLog)] as const);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify([rows, log])).not.toContain("0123456789");
    expect(JSON.parse(decrypt(rows[0].detailsEncrypted, { workspaceId, purpose: "bank_account" }))).toEqual(input);
  });

  it("reports progress until every step is done", async () => {
    const progress = () => run((tx) => setup.setupProgress(tx, workspaceId).then((p) => p.done));
    expect(await progress()).toEqual({ profile: false, products: false, delivery: false, people: false, money: true });
    await run(async (tx) => {
      const { hours } = setup.readOpeningHours({ "Monday.open": "09:00", "Monday.close": "18:00" });
      await setup.saveProfile(tx, workspaceId, { name: "Ada Fashion", category: "Fashion", city: "Lagos", address: "1 Road" }, hours);
      await setup.addZone(tx, workspaceId, setup.zoneSchema.parse({ name: "Lekki", fee: "2,000" }));
      for (const purpose of ["approval", "fulfilment"])
        await setup.addContact(tx, workspaceId, "test", setup.contactSchema.parse({ purpose, name: "Ada", phone: "08031234567" }));
      await importProducts(tx, workspaceId, readProductsCsv("name,price,lowest_price\nBag,15000,13500").products);
    });
    expect(Object.values(await progress()).every(Boolean)).toBe(true);
  });
});

describe("products", () => {
  const product = (over: object = {}) =>
    productSchema.parse({ name: "Gown", price: "40,000", lowestPrice: "35,000", sizes: [{ name: "M", stock: "3" }, { name: "L", stock: "" }], ...over });
  const shop = async () => {
    const id = randomUUID();
    await withWorkspace(id, (tx) => tx.insert(t.workspaces).values({ id, name: "Shop" }));
    return id;
  };

  it("hides a removed size, and brings it back when it is added again", async () => {
    const id = await shop();
    const names = async () => withWorkspace(id, async (tx) => (await listProducts(tx))[0].sizes.map((s) => s.name));
    const productId = await withWorkspace(id, (tx) => saveProduct(tx, id, product()));
    await withWorkspace(id, (tx) => saveProduct(tx, id, product({ sizes: [{ name: "M", stock: "1" }] }), productId));
    expect(await names()).toEqual(["M"]);
    await withWorkspace(id, (tx) => saveProduct(tx, id, product(), productId));
    expect(await names()).toEqual(["L", "M"]);
    await expect(withWorkspace(id, (tx) => saveProduct(tx, id, product({ name: "GOWN" })))).rejects.toThrow();
  });

  it("refuses a lowest price above the price, and repeated sizes", () => {
    expect(() => product({ lowestPrice: "41,000" })).toThrow();
    expect(() => product({ sizes: [{ name: "M", stock: "" }, { name: "m", stock: "" }] })).toThrow();
    expect(() => product({ sizes: [{ name: "M", stock: "-1" }] })).toThrow();
  });

  it("groups CSV rows into sizes and updates products it already knows", async () => {
    const id = await shop();
    const csv = '\uFEFFName,Size,Price,Lowest Price,Stock,Description\nGreen gown,M,"40,000","35,000",3,"Silk, lined"\nGreen gown,L,"40,000","35,000",2,\n\nBag,,15000,13500,,\n';
    const { products, errors } = readProductsCsv(csv);
    expect(errors).toEqual([]);
    expect(await withWorkspace(id, (tx) => importProducts(tx, id, products))).toEqual({ added: 2, updated: 0 });
    const second = readProductsCsv("name,size,price,lowest_price,stock\ngreen gown,M,42000,36000,9").products;
    expect(await withWorkspace(id, (tx) => importProducts(tx, id, second))).toEqual({ added: 0, updated: 1 });
    const gown = (await withWorkspace(id, (tx) => listProducts(tx))).find((p) => p.name === "green gown")!;
    expect(gown).toMatchObject({ priceKobo: 4_200_000, description: "Silk, lined" });
    expect(gown.sizes.map((s) => [s.name, s.stock])).toEqual([["M", 9]]);
  });

  it("names the exact spreadsheet row for each problem", () => {
    const csv = 'name,size,price,lowest_price,stock\nGood,,100,90,1\n\nBad price,,abc,90,1\n,,100,90,1\nHigh floor,,100,200,1\nGood,L,150,90,1\nComma,,40,000,35000,1';
    expect(readProductsCsv(csv).errors.map((e) => e.row)).toEqual([4, 5, 6, 7, 8]);
    expect(readProductsCsv("name,price\nA,1").errors).toEqual([{ row: 1, message: "Missing column: lowest_price" }]);
    expect(readProductsCsv("name,price,lowest_price\n").errors).toHaveLength(1);
  });
});
