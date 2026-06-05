import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "COD Autopilot",
  description: "Fulfilment, tracking & COD reconciliation for Pakistani e-commerce.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
