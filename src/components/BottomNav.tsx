"use client";

import { Brain, Compass, Settings, Target } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/", label: "امروز", icon: Compass },
  { href: "/goals", label: "اهداف", icon: Target },
  { href: "/memory", label: "حافظه", icon: Brain },
  { href: "/settings", label: "تنظیمات", icon: Settings },
];

export function BottomNav() {
  const pathname = usePathname();

  if (pathname.startsWith("/login") || pathname.startsWith("/register")) {
    return null;
  }

  return (
    <nav
      aria-label="منوی اصلی"
      className="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-md border-t border-slate-200/90 bg-white/95 px-3 pt-2 pb-[calc(0.65rem+env(safe-area-inset-bottom))] backdrop-blur-md"
    >
      <ul className="grid grid-cols-4 gap-1 text-center text-[11px] font-medium">
        {navItems.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex flex-col items-center gap-1 rounded-xl py-1.5 transition ${
                  isActive
                    ? "bg-teal-50 font-bold text-teal-700"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
