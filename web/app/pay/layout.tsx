import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "School Licence Checkout",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function PayLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
