import { asc } from "drizzle-orm";
import { ActionButton, Field, Form, Select, Submit } from "@/components/form";
import { OwnerOnly, Page, Section } from "@/components/page";
import { contacts } from "@/db/schema";
import { inWorkspace } from "@/lib/session";
import { addContact, removeContact } from "../actions";

const roles = [
  { value: "approval", label: "Approves payments and discounts" },
  { value: "fulfilment", label: "Packs and sends orders" },
];

export default async function People({ params }: PageProps<"/b/[workspaceId]/settings/people">) {
  const { workspaceId } = await params;
  const { people, role } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    people: await tx.select().from(contacts).orderBy(asc(contacts.purpose), asc(contacts.name)),
    role,
  }));
  return (
    <Page title="People" intro="Who Njire messages on WhatsApp. One person can do both jobs: add them twice.">
      <Section title="Your team">
        {people.length === 0 ? (
          <p className="text-muted">No one yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-4 py-3">
                <span className="flex-1">
                  <span className="block font-medium">{person.name}</span>
                  <span className="text-muted">
                    {roles.find((r) => r.value === person.purpose)?.label}, {person.phone}
                  </span>
                </span>
                {role === "owner" && (
                  <ActionButton action={removeContact.bind(null, workspaceId, person.id)} label={`Remove ${person.name}`}>
                    Remove
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Add a person" intro="Anyone who approves payments can release your bank details to a customer, so check the number carefully.">
        {role !== "owner" ? (
          <OwnerOnly />
        ) : (
          <Form action={addContact.bind(null, workspaceId)}>
            <Select label="What they do" name="purpose" options={roles} placeholder="Choose one" />
            <Field label="Name" name="name" />
            <Field label="WhatsApp number" name="phone" type="tel" placeholder="0803 123 4567" />
            <Submit busy="Adding…">Add person</Submit>
          </Form>
        )}
      </Section>
    </Page>
  );
}
