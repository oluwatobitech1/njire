import { asc } from "drizzle-orm";
import { Field, Form, RemoveButton, Select, Submit } from "@/components/form";
import { buttonClass } from "@/components/styles";
import { Icon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Empty, Panel } from "@/components/ui/panel";
import { Table } from "@/components/ui/table";
import { contacts } from "@/db/schema";
import { inWorkspace } from "@/lib/session";
import { addContact, removeContact } from "../actions";

const jobs = [
  { value: "approval", label: "Approves payments" },
  { value: "fulfilment", label: "Packs orders" },
];

export default async function People({ params }: PageProps<"/b/[workspaceId]/settings/people">) {
  const { workspaceId } = await params;
  const { people, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    people: await tx.select().from(contacts).orderBy(asc(contacts.purpose), asc(contacts.name)),
    owner: role === "owner",
  }));
  const add = owner && (
    <Modal
      triggerClass={buttonClass}
      title="Add a person"
      trigger={
        <>
          <Icon name="plus" size={18} />
          Add person
        </>
      }
    >
      <Form action={addContact.bind(null, workspaceId)}>
        <Select label="What they do" name="purpose" options={jobs} placeholder="Choose one" />
        <Field label="Name" name="name" />
        <Field
          label="WhatsApp number"
          name="phone"
          type="tel"
          placeholder="0803 123 4567"
          hint="Check this carefully. Anyone who approves payments can release your bank details to a customer."
        />
        <Submit busy="Adding…">Save person</Submit>
      </Form>
    </Modal>
  );
  return (
    <Panel flush title="People" intro="Who Njire messages on WhatsApp. If one person does both jobs, add them twice." action={people.length > 0 && add}>
      {people.length === 0 ? (
        <Empty title="No one yet" action={add}>
          Add at least one person to approve payments, and one to pack orders.
        </Empty>
      ) : (
        <Table
          label="People"
          columns={[{ label: "Name" }, { label: "Job" }, { label: "WhatsApp", wide: true }, ...(owner ? [{ label: "Actions", align: "right" as const }] : [])]}
          rows={people.map((person) => ({
            key: person.id,
            cells: [
              person.name,
              jobs.find((job) => job.value === person.purpose)?.label,
              <span key="phone" className="tabular-nums">
                {person.phone}
              </span>,
              ...(owner
                ? [
                    <RemoveButton key="remove" name={person.name} action={removeContact.bind(null, workspaceId, person.id)}>
                      Njire will stop messaging this person about {person.purpose === "approval" ? "approvals" : "new orders"}.
                    </RemoveButton>,
                  ]
                : []),
            ],
          }))}
        />
      )}
    </Panel>
  );
}
