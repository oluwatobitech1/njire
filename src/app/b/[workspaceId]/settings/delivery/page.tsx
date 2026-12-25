import { asc } from "drizzle-orm";
import { Field, Form, RemoveButton, Submit } from "@/components/form";
import { buttonClass } from "@/components/styles";
import { Icon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Empty, Panel } from "@/components/ui/panel";
import { Table } from "@/components/ui/table";
import { deliveryZones } from "@/db/schema";
import { formatKobo } from "@/lib/format";
import { inWorkspace } from "@/lib/session";
import { addZone, removeZone } from "../actions";

export default async function Delivery({ params }: PageProps<"/b/[workspaceId]/settings/delivery">) {
  const { workspaceId } = await params;
  const { zones, owner } = await inWorkspace(workspaceId, async (tx, { role }) => ({
    zones: await tx.select().from(deliveryZones).orderBy(asc(deliveryZones.name)),
    owner: role === "owner",
  }));
  const add = owner && (
    <Modal
      triggerClass={buttonClass}
      title="Add a delivery area"
      trigger={
        <>
          <Icon name="plus" size={18} />
          Add area
        </>
      }
    >
      <Form action={addZone.bind(null, workspaceId)}>
        <Field label="Area" name="name" placeholder="Lekki" hint="To change a fee, use the same area name again." />
        <Field label="Delivery fee (₦)" name="fee" inputMode="decimal" hint="Enter 0 for free delivery" />
        <Field label="How long it takes (optional)" name="deliveryTime" placeholder="1 to 2 days" />
        <Submit>Save area</Submit>
      </Form>
    </Modal>
  );
  return (
    <Panel flush title="Delivery areas" intro="Your agent quotes only these areas and fees. It passes any other area to a person." action={zones.length > 0 && add}>
      {zones.length === 0 ? (
        <Empty title="No areas yet" action={add}>
          Add the places you deliver to, and what you charge for each.
        </Empty>
      ) : (
        <Table
          label="Delivery areas"
          columns={[{ label: "Area" }, { label: "Time", wide: true }, { label: "Fee", align: "right" }, ...(owner ? [{ label: "Actions", align: "right" as const }] : [])]}
          rows={zones.map((zone) => ({
            key: zone.id,
            cells: [
              zone.name,
              <span key="time" className="text-muted">
                {zone.deliveryTime || "Not set"}
              </span>,
              zone.feeKobo ? formatKobo(zone.feeKobo) : "Free",
              ...(owner
                ? [
                    <RemoveButton key="remove" name={zone.name} action={removeZone.bind(null, workspaceId, zone.id)}>
                      Your agent will stop offering delivery to this area. Existing orders are not affected.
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
