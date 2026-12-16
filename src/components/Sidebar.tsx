"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronRight, Home, Bell, CheckSquare, FolderKanban, Trash2, Users, Settings, BarChart3, Search, CalendarDays, Star, Pin } from "lucide-react";

const BASE = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/notifications", label: "Notifications", Icon: Bell },
  { href: "/my-tasks", label: "My Tasks", Icon: CheckSquare },
  { href: "/search", label: "Search", Icon: Search },
  { href: "/projects", label: "Projects", Icon: FolderKanban },
  { href: "/calendar", label: "Calendar", Icon: CalendarDays },
  { href: "/trash", label: "Trash", Icon: Trash2 },
];

type SidebarProject = { id: string; name: string; pinned?: boolean; starred?: boolean };

export default function Sidebar({ isAdmin, unread, projects = [] }: { isAdmin: boolean; unread?: number; projects?: SidebarProject[] }) {
  const path = usePathname();
  const [projectsOpen, setProjectsOpen] = useState(path.startsWith("/projects"));
  const items = [
    ...BASE,
    ...(isAdmin ? [{ href: "/people", label: "People", Icon: Users }, { href: "/reports", label: "Reports", Icon: BarChart3 }] : []),
    { href: "/settings", label: "Settings", Icon: Settings },
  ];
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const starredProjects = projects.filter((p) => p.starred);
  const renderProject = (p: SidebarProject, grp: "star" | "all") => {
    const on = path === `/projects/${p.id}` || path.startsWith(`/projects/${p.id}/`);
    return (
      <Link
        key={`${grp}-${p.id}`}
        href={`/projects/${p.id}`}
        aria-current={on ? "page" : undefined}
        className={`side-item${on ? " side-item-active" : ""}`}
      >
        <span className="truncate">{p.name}</span>
        {grp === "star" ? (
          <Star size={13} className="ml-auto shrink-0 fill-amber-500 text-amber-500" aria-hidden="true" />
        ) : p.pinned ? (
          <Pin size={13} className="ml-auto shrink-0 text-amber-600 dark:text-amber-400" aria-label="Pinned for the team" />
        ) : null}
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-2">
      {items.map(({ href, label, Icon }) =>
        href === "/projects" ? (
          <div key={href}>
            <div className={`side-item${active(href) && path === href ? " side-item-active" : ""} !p-0`}>
              <Link href={href} aria-current={path === href ? "page" : undefined} className="flex flex-1 items-center gap-2 px-3 py-2">
                <Icon size={18} aria-hidden="true" /> {label}
              </Link>
              <button
                type="button"
                aria-label={projectsOpen ? "Collapse projects" : "Expand projects"}
                aria-expanded={projectsOpen}
                onClick={() => setProjectsOpen((o) => !o)}
                className="mr-1 rounded-md p-1 hover:bg-stone-200 dark:hover:bg-stone-600"
              >
                {projectsOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
              </button>
            </div>
            {projectsOpen && (
              <div className="mt-1 flex flex-col gap-1 pl-6">
                {starredProjects.length > 0 && (
                  <>
                    <div className="px-3 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                      Starred
                    </div>
                    {starredProjects.map((p) => renderProject(p, "star"))}
                    <div className="mx-3 my-1 border-t border-stone-200 dark:border-stone-700" />
                  </>
                )}
                {projects.map((p) => renderProject(p, "all"))}
              </div>
            )}
          </div>
        ) : (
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
        ),
      )}
    </nav>
  );
}
