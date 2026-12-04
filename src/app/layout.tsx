import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Collaboration Tool",
  description: "Internal team task and project collaboration",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
