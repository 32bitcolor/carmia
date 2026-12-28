import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { APPEARANCE_COOKIE, asAppearance } from "@/lib/appearance";

export const metadata: Metadata = { applicationName: "Carmia", title: { default: "Carmia", template: "%s · Carmia" } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const appearance = asAppearance((await cookies()).get(APPEARANCE_COOKIE)?.value);
  return (
    <html lang="en" data-appearance={appearance}>
      <body>{children}</body>
    </html>
  );
}
