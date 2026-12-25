import { eq } from "drizzle-orm";
import { Field, Form, Select, Submit } from "@/components/form";
import { OwnerOnly, Page, Section } from "@/components/page";
import { bankAccounts, workspaces } from "@/db/schema";
import { koboToInput } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { moneyRulesSchema } from "@/services/rules";
import { saveBank, saveDiscount } from "../actions";

export default async function Money({ params }: PageProps<"/b/[workspaceId]/settings/money">) {
  const { workspaceId } = await params;
  const { rules, isSet, bank, role } = await inWorkspace(workspaceId, async (tx, { role }) => {
    const [row] = await tx.select({ rules: workspaces.moneyRules }).from(workspaces).where(eq(workspaces.id, workspaceId));
    const [bank] = await tx.select({ lastFour: bankAccounts.lastFour }).from(bankAccounts);
    return { rules: moneyRulesSchema.parse(row.rules), isSet: "discountLimit" in (row.rules as object), bank, role };
  });
  const limit = rules.discountLimit;
  if (role !== "owner")
    return (
      <Page title="Money rules">
        <OwnerOnly />
      </Page>
    );
  return (
    <Page title="Money rules" intro="Every payment needs your approval before the customer gets bank details or a payment link.">
      <Section title="Discount limit" intro="The most your agent may take off a product without asking you. It never goes below a product’s lowest price.">
        <Form action={saveDiscount.bind(null, workspaceId)}>
          <Select
            label="Limit by"
            name="type"
            defaultValue={limit.type === "amount" && isSet ? "amount" : "percent"}
            options={[
              { value: "percent", label: "Percentage" },
              { value: "amount", label: "Naira amount per item" },
            ]}
          />
          <Field
            label="Limit"
            name="value"
            inputMode="decimal"
            hint="For example, 5 for 5%, or 2,000 for ₦2,000. Enter 0 for no discounts."
            defaultValue={isSet ? (limit.type === "percent" ? String(limit.basisPoints / 100) : koboToInput(limit.kobo)) : ""}
          />
          <Submit>Save limit</Submit>
        </Form>
      </Section>
      <Section
        title="Bank account for transfers"
        intro={bank ? `Saved account ending ${bank.lastFour}. Fill this in only to replace it.` : "Stored encrypted. Customers see it only after you approve their order."}
      >
        <Form action={saveBank.bind(null, workspaceId)}>
          <Field label="Bank" name="bankName" autoComplete="off" />
          <Field label="Account name" name="accountName" autoComplete="off" />
          <Field label="Account number" name="accountNumber" inputMode="numeric" autoComplete="off" />
          <Submit>{bank ? "Replace account" : "Save account"}</Submit>
        </Form>
      </Section>
    </Page>
  );
}
