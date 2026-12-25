import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "./auth";

// Sign-in addresses have one or two parts, such as /sign-out and /sign-in/email, so two folders cover them all.
const handle = (method: "GET" | "POST") => (request: Request) => toNextJsHandler(auth())[method](request);
export const GET = handle("GET");
export const POST = handle("POST");
