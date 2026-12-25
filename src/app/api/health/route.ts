import { databaseIsSafe } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (await databaseIsSafe()) return Response.json({ status: "ok" });
    console.error("Health check: the app's database role is unsafe or migrations have not run");
  } catch (error) {
    console.error("Health check failed:", error instanceof Error ? error.message : "unknown error");
  }
  return Response.json({ status: "unavailable" }, { status: 503 });
}
