"use client";

import * as React from "react";
import { Download, LogOut, Smartphone } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/app-1-utils/sidebar";
import { app1Nav, app1User, type NavId } from "@/components/ui/app-1-utils/app-1-data";

export interface App1SidebarProps {
  active?: NavId;
  onNavigate?: (id: NavId) => void;
  badges?: Partial<Record<NavId, number>>;
  user?: { name: string; email?: string; initials: string; avatar?: string; role?: string };
  appName?: string;
  onSignOut?: () => void;
  fieldAppHref?: string;
  /** limit the nav to these pages (e.g. for reviewers) */
  allowed?: NavId[];
}

/** Brand mark: the HerpWatch Scale (hexagonal keeled scale) on a slate tile. */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden>
      <rect width="512" height="512" rx="116" fill="#1b2430" />
      <g fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" transform="translate(96 96) scale(13.333)">
        <path d="M12 3l7.5 4.3v9.4L12 21l-7.5-4.3V7.3z" /><path d="M12 7.5v9" /><path d="M8.6 9.5 12 7.5l3.4 2" />
      </g>
    </svg>
  );
}

/** "Install console" (native prompt when the browser offers one, otherwise instructions). */
function InstallConsole() {
  const standalone = typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone);
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => { window.addEventListener("hw-installable", force); return () => window.removeEventListener("hw-installable", force); }, []);
  if (standalone) return null;
  const onClick = async () => {
    const ev = (window as unknown as { __hwInstall?: Event & { prompt: () => void } }).__hwInstall;
    if (ev) { ev.prompt(); return; }
    alert("Install HerpWatch Console:\n\n• Chrome / Edge (computer): click the install icon at the right end of the address bar, or ⋮ menu → Install.\n• Android: ⋮ menu → Add to Home screen.\n• iPhone / iPad (Safari): Share → Add to Home Screen.");
  };
  return <Button variant="secondary" size="sm" className="justify-start" onClick={onClick}><Download /> Install console</Button>;
}

export function App1Sidebar({ active = "overview", onNavigate, badges = {}, user = app1User, appName = "HerpWatch", onSignOut, fieldAppHref = "../app.html", allowed }: App1SidebarProps) {
  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-4">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold leading-tight">{appName}</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-sidebar-foreground/60">Admin dashboard</p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent className="py-2">
        {app1Nav.map((g) => ({ ...g, items: g.items.filter((it) => !allowed || allowed.includes(it.id)) })).filter((g) => g.items.length).map((g) => (
          <SidebarGroup key={g.group}>
            <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
            <SidebarMenu>
              {g.items.map((it) => (
                <SidebarMenuItem key={it.id}>
                  <SidebarMenuButton isActive={active === it.id} onClick={() => onNavigate?.(it.id)} aria-current={active === it.id ? "page" : undefined}>
                    <it.icon aria-hidden />
                    <span>{it.label}</span>
                  </SidebarMenuButton>
                  {!!badges[it.id] && <SidebarMenuBadge aria-label={`${badges[it.id]} pending`}>{badges[it.id]}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <InstallConsole />
        <Button variant="outline" size="sm" asChild className="justify-start">
          <a href={fieldAppHref}><Smartphone /> Open field app</a>
        </Button>
        <div className="flex items-center gap-3 rounded-md px-1 py-1.5">
          <Avatar className="size-8">
            {user.avatar ? <AvatarImage src={user.avatar} alt={user.name} /> : null}
            <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary">{user.initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-sidebar-foreground/60">{user.email}</p>
          </div>
          {onSignOut && (
            <Button variant="ghost" size="icon" className="size-8" onClick={onSignOut} aria-label="Sign out">
              <LogOut />
            </Button>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

export default App1Sidebar;
