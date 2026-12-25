import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { googleEnabled } from "@/lib/auth";
import { currentUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

export default async function Page() {
  if (await currentUser()) redirect("/start");
  return <AuthForm mode="sign-in" google={googleEnabled()} />;
}
