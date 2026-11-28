import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Create School Account",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
