import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { googleEnabled } from "@/lib/auth";
import { currentUser } from "@/lib/session";

export default async function Page() {
  if (await currentUser()) redirect("/start");
  return <AuthForm mode="sign-up" google={googleEnabled()} />;
}
