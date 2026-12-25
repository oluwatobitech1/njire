import { eq } from "drizzle-orm";
import { Field, FieldError, Form, Select, Submit, TimeField } from "@/components/form";
import { OwnerOnly, Panel } from "@/components/ui/panel";
import { workspaces } from "@/db/schema";
import { inWorkspace } from "@/lib/session";
import { categories, days, type OpeningHours } from "@/services/setup";
import { saveProfile } from "../actions";

export default async function Business({ params }: PageProps<"/b/[workspaceId]/settings/business">) {
  const { workspaceId } = await params;
  const { business, role } = await inWorkspace(workspaceId, async (tx, { role }) => {
    const [business] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId));
    return { business, role };
  });
  const hours = business.openingHours as OpeningHours;
  return (
    <Panel className="max-w-2xl" title="Business details" intro="Your agent uses these to answer questions about where you are and when you are open.">
      {role !== "owner" ? (
        <OwnerOnly />
      ) : (
        <Form action={saveProfile.bind(null, workspaceId)}>
          <Field label="Business name" name="name" defaultValue={business.name} />
          <Select label="What do you sell?" name="category" options={categories} defaultValue={business.category ?? ""} />
          <Field label="City" name="city" defaultValue={business.city ?? ""} />
          <Field label="Address" name="address" defaultValue={business.address ?? ""} />
          <fieldset>
            <legend className="font-medium">Opening hours</legend>
            <p className="mt-1 text-sm text-muted">Leave a day empty if you are closed.</p>
            <div className="mt-3 space-y-2">
              {days.map((day) => (
                <div key={day} className="grid grid-cols-2 items-center gap-x-3 gap-y-1.5 sm:grid-cols-[6.5rem_1fr_1fr]">
                  <span className="col-span-2 sm:col-span-1">{day}</span>
                  <TimeField name={`${day}.open`} label={`${day} opening time`} defaultValue={hours[day]?.open} />
                  <TimeField name={`${day}.close`} label={`${day} closing time`} defaultValue={hours[day]?.close} />
                  <div className="col-span-2 sm:col-span-3">
                    <FieldError name={day} />
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
          <Submit>Save details</Submit>
        </Form>
      )}
    </Panel>
  );
}
