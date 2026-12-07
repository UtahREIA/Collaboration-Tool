"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Bell, CheckSquare, FolderKanban, Trash2, Users, Settings, BarChart3, Search, CalendarDays } from "lucide-react";

const BASE = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/notifications", label: "Notifications", Icon: Bell },
  { href: "/my-tasks", label: "My Tasks", Icon: CheckSquare },
  { href: "/search", label: "Search", Icon: Search },
  { href: "/projects", label: "Projects", Icon: FolderKanban },
  { href: "/calendar", label: "Calendar", Icon: CalendarDays },
  { href: "/trash", label: "Trash", Icon: Trash2 },
];

export default function Sidebar({ isAdmin, unread }: { isAdmin: boolean; unread?: number }) {
  const path = usePathname();
  const items = [
    ...BASE,
    ...(isAdmin ? [{ href: "/people", label: "People", Icon: Users }, { href: "/reports", label: "Reports", Icon: BarChart3 }] : []),
    { href: "/settings", label: "Settings", Icon: Settings },
  ];
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-2">
      {items.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={active(href) ? "page" : undefined}
          className={`side-item${active(href) ? " side-item-active" : ""}`}
        >
          <Icon size={18} aria-hidden="true" /> {label}
          {href === "/notifications" && unread && unread > 0 ? (
            <span className="ml-auto min-w-[18px] rounded-full bg-amber-600 px-1 text-center text-[11px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
