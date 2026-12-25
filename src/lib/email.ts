import "server-only";

/**
 * No email provider is connected yet. In development the message is printed in the terminal.
 * In production this fails loudly, so nobody is told an email was sent when it was not.
 */
export async function sendEmail(message: { to: string; subject: string; text: string }) {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_CONSOLE_EMAIL !== "yes")
    throw new Error("No email provider is connected");
  console.log(`\n[Email not sent, development only]\nTo: ${message.to}\nSubject: ${message.subject}\n${message.text}\n`);
}
