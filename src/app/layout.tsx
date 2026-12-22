import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import { Shell } from "@/components/Shell";
import { StoreProvider } from "@/components/state";
import "./globals.css";
import "./views.css";
import "./simple.css";

export const metadata: Metadata = {
  title: "CreditTwin — test a payment before you make it",
  description: "A fictional demo that shows what a card payment split does to dues, cash and utilisation.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f2742" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <StoreProvider>
          <Shell>{children}</Shell>
        </StoreProvider>
      </body>
    </html>
  );
}
