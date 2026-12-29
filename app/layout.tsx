import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "Maple Street Clinic (fake demo)" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
