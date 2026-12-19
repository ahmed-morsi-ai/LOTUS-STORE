"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function StorefrontChromeVisibility({
  children,
}: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();
  const isAdminPath = /^\/(?:ar|en)\/admin(?:\/|$)/.test(pathname);

  return isAdminPath ? null : children;
}
