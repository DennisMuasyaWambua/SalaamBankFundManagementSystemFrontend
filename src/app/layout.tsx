import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Salaam Investment Bank | Fund Management",
  description: "Integrated Shariah-compliant fund management platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
