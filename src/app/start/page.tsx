import { redirect } from "next/navigation";
import { Field, Form, Select, Submit } from "@/components/form";
import { myWorkspaces, requireUser } from "@/lib/session";
import { categories } from "@/services/setup";
import { createBusiness } from "./actions";

export default async function Start() {
  const user = await requireUser();
  const [first] = await myWorkspaces();
  if (first) redirect(`/b/${first.id}`);
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 py-12">
      <p className="font-display text-2xl font-bold text-brand">Njire</p>
      <h1 className="mt-12 font-display text-3xl font-semibold">Tell us about your business</h1>
      <p className="mt-3 mb-8 text-muted">Welcome, {user.name}. You can change these details later.</p>
      <Form action={createBusiness}>
        <Field label="Business name" name="name" autoComplete="organization" />
        <Select label="What do you sell?" name="category" options={categories} placeholder="Choose a category" />
        <Field label="City" name="city" autoComplete="address-level2" />
        <Submit busy="Creating…">Create business</Submit>
      </Form>
    </main>
  );
}
