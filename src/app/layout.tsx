import type { Metadata } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Njire",
  description: "An AI sales agent that answers your customers and asks before any money step.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        {process.env.PREVIEW_MODE === "yes" && (
          <p className="bg-ink px-4 py-2 text-center text-sm text-white">
            Test version. Please do not enter real bank details or customer information.
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
