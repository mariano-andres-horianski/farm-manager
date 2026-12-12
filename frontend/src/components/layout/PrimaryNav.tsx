"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  label: string;
  href: string;
}

interface PrimaryNavProps {
  items: readonly NavItem[];
}

export function PrimaryNav({ items }: PrimaryNavProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary">
      <ul className="flex items-center gap-3 text-xs text-slate-300 sm:gap-6 sm:text-sm">
        {items.map((item) => {
          const isRoute =
            item.href.startsWith("/") && !item.href.includes("#");
          const isActive = isRoute && pathname === item.href;

          return (
            <li key={item.label}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`transition-colors hover:text-emerald-400 ${
                  isActive ? "font-medium text-emerald-400" : ""
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
