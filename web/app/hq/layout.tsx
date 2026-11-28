import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "CogniTara HQ",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function HqLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
