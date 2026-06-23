import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "California Tenant Rights Assistant",
  description:
    "Free, plain-language information about California tenant rights on security deposits, repairs & habitability, and landlord entry \u2014 grounded in the statutes, with citations. Legal information, not legal advice.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
