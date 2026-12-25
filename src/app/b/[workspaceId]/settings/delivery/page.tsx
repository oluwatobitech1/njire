import { asc } from "drizzle-orm";
import { ActionButton, Field, Form, Submit } from "@/components/form";
import { OwnerOnly, Page, Section } from "@/components/page";
import { deliveryZones } from "@/db/schema";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { addZone, removeZone } from "../actions";

export default async function Delivery({ params }: PageProps<"/b/[workspaceId]/settings/delivery">) {
  const { workspaceId } = await params;
  const { zones, role } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    zones: await tx.select().from(deliveryZones).orderBy(asc(deliveryZones.name)),
    role,
  }));
  return (
    <Page title="Delivery" intro="Your agent quotes only the areas and fees listed here. It passes any other area to a person.">
      <Section title="Areas you deliver to">
        {zones.length === 0 ? (
          <p className="text-muted">No areas yet.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {zones.map((zone) => (
              <li key={zone.id} className="flex items-center gap-4 py-3">
                <span className="flex-1">
                  <span className="block font-medium">{zone.name}</span>
                  {zone.deliveryTime && <span className="text-muted">{zone.deliveryTime}</span>}
                </span>
                <span className="tabular-nums">{zone.feeKobo ? formatKobo(zone.feeKobo) : "Free"}</span>
                {role === "owner" && (
                  <ActionButton action={removeZone.bind(null, workspaceId, zone.id)} label={`Remove ${zone.name}`}>
                    Remove
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Add an area" intro="To change a fee, add the same area again with the new amount.">
        {role !== "owner" ? (
          <OwnerOnly />
        ) : (
          <Form action={addZone.bind(null, workspaceId)}>
            <Field label="Area" name="name" placeholder="Lekki" />
            <Field label="Delivery fee (₦)" name="fee" inputMode="decimal" hint="Enter 0 for free delivery" />
            <Field label="How long it takes (optional)" name="deliveryTime" placeholder="1 to 2 days" />
            <Submit busy="Adding…">Add area</Submit>
          </Form>
        )}
      </Section>
    </Page>
  );
}
