import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import { Shell } from "@/components/Shell";
import { StoreProvider } from "@/components/store";
import "./design.css";
import "./app.css";

export const metadata: Metadata = {
  title: "CreditTwin — build a better credit score, starting with a plan",
  description: "Plan card payments around your cash and due dates, and check what actually happened. A fictional demo.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#103d34" };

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
