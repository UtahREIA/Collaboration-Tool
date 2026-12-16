"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Menu, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Avatar from "@/components/Avatar";
import Sidebar from "@/components/Sidebar";
import ThemeToggle from "@/components/ThemeToggle";

type Props = {
  isAdmin: boolean;
  unread: number;
  projects: { id: string; name: string; pinned?: boolean; starred?: boolean }[];
  profile: { full_name: string | null; email: string; avatar_url: string | null };
  signOut: () => void;
  children: React.ReactNode;
};

export default function AppShell({ isAdmin, unread, projects, profile, signOut, children }: Props) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const path = usePathname();

  useEffect(() => {
    setOpen(false);
  }, [path]);

  // Remember the desktop collapse choice across reloads.
  useEffect(() => {
    try { setCollapsed(localStorage.getItem("sidebar-collapsed") === "1"); } catch {}
  }, []);
  function collapseSidebar(v: boolean) {
    setCollapsed(v);
    try { localStorage.setItem("sidebar-collapsed", v ? "1" : "0"); } catch {}
  }

  const logo = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Blueprint" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg object-contain" />
      <span className="font-semibold leading-tight">Blueprint</span>
    </>
  );

  const sidebar = (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-4">
        <div className="flex min-w-0 items-center gap-2">{logo}</div>
        <button
          type="button"
          onClick={() => collapseSidebar(true)}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="hidden shrink-0 rounded-md p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-700 dark:hover:text-white md:inline-flex"
        >
          <PanelLeftClose size={18} />
        </button>
      </div>
      <Sidebar isAdmin={isAdmin} unread={unread} projects={projects} />
      <div className="mt-auto border-t border-stone-200 p-3 dark:border-stone-700">
        <Link href="/settings" className="mb-2 flex items-center gap-2 rounded-md p-2 hover:bg-stone-100 dark:hover:bg-stone-700">
          <Avatar url={profile.avatar_url} name={profile.full_name} email={profile.email} size={32} />
          <span className="truncate text-sm font-medium">{profile.full_name || profile.email}</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <form action={signOut} className="flex-1">
            <button type="submit" className="btn-secondary w-full">Sign out</button>
          </form>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen">
      {collapsed ? (
        <div className="sticky top-0 hidden h-screen w-12 shrink-0 flex-col items-center border-r border-stone-200 bg-white py-4 dark:border-stone-700 dark:bg-stone-800 md:flex">
          <button
            type="button"
            onClick={() => collapseSidebar(false)}
            aria-label="Open sidebar"
            title="Open sidebar"
            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-700 dark:hover:text-white"
          >
            <PanelLeftOpen size={20} />
          </button>
        </div>
      ) : (
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-800 md:flex">
          {sidebar}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-stone-200 bg-white px-4 py-3 dark:border-stone-700 dark:bg-stone-800 md:hidden">
          <button aria-label="Open menu" onClick={() => setOpen(true)} className="btn-secondary px-2">
            <Menu size={20} />
          </button>
          {logo}
          <div className="ml-auto flex items-center gap-2">
            <Link href="/notifications" aria-label="Notifications" className="relative btn-secondary px-2">
              <Bell size={20} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-amber-600 px-1 text-center text-[11px] font-semibold text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </Link>
            <ThemeToggle />
          </div>
        </div>
        {open && (
          <div className="md:hidden">
            <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setOpen(false)} />
            <aside className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-y-auto border-r border-stone-200 bg-white transition-transform dark:border-stone-700 dark:bg-stone-800">
              <button aria-label="Close menu" onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-md p-1 hover:bg-stone-100 dark:hover:bg-stone-700">
                <X size={20} />
              </button>
              {sidebar}
            </aside>
          </div>
        )}
        <main className="app-canvas min-w-0 flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
