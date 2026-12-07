"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/my-tasks", label: "My Tasks" },
  { href: "/projects", label: "Projects" },
];

export default function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const items = [...LINKS, ...(isAdmin ? [{ href: "/people", label: "People" }] : []), { href: "/settings", label: "Settings" }];
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <nav aria-label="Main" className="flex items-center gap-1 text-sm">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={isActive(it.href) ? "page" : undefined}
          className={`nav-tab${isActive(it.href) ? " nav-tab-active" : ""}`}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
