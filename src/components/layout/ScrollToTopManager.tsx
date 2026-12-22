"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function ScrollToTopManager() {
  const pathname = usePathname();
  const prevPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    const prevPathname = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    if (prevPathname !== null && prevPathname !== pathname) {
      const hash = window.location.hash;
      if (!hash || hash === "#hero") {
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
        const raf = requestAnimationFrame(() => {
          if (!window.location.hash || window.location.hash === "#hero") {
            window.scrollTo({ top: 0, left: 0, behavior: "auto" });
          }
        });
        return () => cancelAnimationFrame(raf);
      }
    }
  }, [pathname]);

  return null;
}
