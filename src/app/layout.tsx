import type { Metadata } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: { default: "Njire", template: "%s | Njire" },
  description: "An AI sales agent that answers your customers and asks before any money step.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        {process.env.PREVIEW_MODE === "yes" && (
          <p className="bg-[#f3c24b] px-4 py-2 text-center text-sm font-medium text-forest">
            Test version. Please do not enter real bank details or customer information.
          </p>
        )}
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
