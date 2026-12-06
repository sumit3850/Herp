import * as React from "react";
import { ChevronRight, Crown, DatabaseZap, Download, Gift, ShieldCheck, ShieldOff, UserCheck, UserX, Users, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PackDot, PageHeader, RegionSelect, ReviewBadge, SearchInput } from "@/components/common";
import { useAction, useData } from "@/lib/store";
import { fmtDate, fmtDateTime, num, timeAgo } from "@/lib/format";
import type { AdminUser, Profile, UserDetail } from "@/lib/hw";

export const ROLE_LABEL: Record<string, string> = { user: "Observer", reviewer: "Reviewer", admin: "Admin" };
export const STATUS_LABEL: Record<string, string> = { approved: "Active", pending: "Pending approval", blocked: "Suspended" };
const DAY = 864e5;

function RoleBadge({ u }: { u: Pick<AdminUser, "role" | "is_owner"> }) {
  if (u.is_owner || u.role === "admin") return <Badge className="gap-1"><Crown className="size-3" /> Admin</Badge>;
  return u.role === "reviewer" ? <Badge variant="success">Reviewer</Badge> : <span className="text-sm text-muted-foreground">Observer</span>;
}
function StatusBadge({ status }: { status: string }) {
  if (status === "blocked") return <Badge variant="destructive">Suspended</Badge>;
  if (status === "pending") return <Badge variant="warning">Pending</Badge>;
  return <span className="text-sm text-muted-foreground">Active</span>;
}
const activeText = (iso: string | null) => (iso ? timeAgo(iso) : "never");

/* older databases (before v11): the plain profile list, without counts */
async function loadUsers(hw: ReturnType<typeof useData>["hw"]): Promise<{ rows: AdminUser[]; legacy: boolean }> {
  try { return { rows: await hw.api.admin.userList(), legacy: false }; }
  catch (e) {
    if ((e as { code?: string }).code !== "db_update_needed") throw e;
    const old = await hw.api.admin.users();
    return { legacy: true, rows: old.map((u) => ({
      id: u.id, username: u.username, full_name: u.full_name || "", email: u.email || "", phone: u.phone || "", home_region: u.home_region || null, role: u.role, status: u.status,
      is_owner: !!u.is_owner, created_at: u.created_at || null, last_sign_in_at: null, last_active_at: null, checklists: 0, observations: 0, roadkills: 0, rescues: 0,
      pending_reviews: 0, reviews_done: 0, packs: u.packs, suspended_reason: "", suspended_at: null, admin_note: "", access_request: "" })) };
  }
}

/* ═════════════ Users ═════════════ */
export function UsersPage() {
  const { hw, regions, regionName } = useData();
  const act = useAction();
  const [users, setUsers] = React.useState<AdminUser[] | null>(null);
  const [legacy, setLegacy] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [role, setRole] = React.useState("");
  const [region, setRegion] = React.useState("");
  const [joined, setJoined] = React.useState("");
  const [activity, setActivity] = React.useState("");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const load = React.useCallback(async () => { const r = await loadUsers(hw); setUsers(r.rows); setLegacy(r.legacy); }, [hw]);
  React.useEffect(() => { load().catch(() => setUsers([])); }, [load]);
  const [requests, setRequests] = React.useState<Awaited<ReturnType<typeof hw.api.admin.accessRequests>>>([]);
  const loadReq = React.useCallback(() => hw.api.admin.accessRequests().then(setRequests).catch(() => setRequests([])), [hw]);
  React.useEffect(() => { loadReq(); }, [loadReq]);
  const open = requests.filter((r) => r.status === "pending");

  const all = users || [];
  // region filter includes everything below the chosen region (state → districts → islands)
  const under = React.useMemo(() => {
    if (!region) return null;
    const s = new Set([region]); let grew = true;
    while (grew) { grew = false; for (const r of regions) if (r.parent && s.has(r.parent) && !s.has(r.code)) { s.add(r.code); grew = true; } }
    return s;
  }, [region, regions]);
  const now = Date.now();
  const base = all.filter((u) => {
    if (q && !`${u.username} ${u.full_name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (role && u.role !== role) return false;
    if (under && !under.has(u.home_region || "")) return false;
    if (joined && (!u.created_at || now - +new Date(u.created_at) > +joined * DAY)) return false;
    if (activity) {
      const d = +activity, t = u.last_active_at ? +new Date(u.last_active_at) : 0;
      if (d > 0 ? now - t > d * DAY : t && now - t <= -d * DAY) return false;
    }
    return true;
  });
  const list = base.filter((u) => !status || u.status === status);
  const count = (s: string) => base.filter((u) => u.status === s).length;
  const filtered = !!(q || role || region || joined || activity || status);
  const reset = () => { setQ(""); setRole(""); setRegion(""); setJoined(""); setActivity(""); setStatus(""); };
  const reloadAll = () => Promise.all([load(), loadReq()]).then(() => undefined);

  const csv = () => hw.util.download("users.csv", hw.util.toCSV(list.map((u) => ({
    username: u.username, full_name: u.full_name, email: u.email, phone: u.phone, home_region: u.home_region || "", role: ROLE_LABEL[u.role] || u.role, status: STATUS_LABEL[u.status] || u.status,
    joined: u.created_at || "", last_active: u.last_active_at || "", checklists: u.checklists, observations: u.observations, roadkills: u.roadkills, rescues: u.rescues,
    awaiting_review: u.pending_reviews, packs: u.packs.map((e) => `${e.pack}@${e.region}`).join(" "), suspended_reason: u.suspended_reason,
  }))));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Users" description="Everyone with an account. Open a person to see their records, approve or suspend the account, assign the Reviewer role or grant a pack. The Admin role belongs only to the platform owner."
        actions={<Button variant="outline" onClick={csv} disabled={!list.length}><Download /> CSV</Button>} />
      {legacy && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <DatabaseZap className="mt-0.5 size-4 shrink-0" />
          <p>Counts, last activity and the user detail need the latest database. In Supabase open <b>SQL Editor</b>, run <code className="rounded bg-muted px-1">supabase/setup.sql</code> (safe to re-run), then reload.</p>
        </div>
      )}
      {open.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Access requests ({open.length})</CardTitle><CardDescription>People asking for reviewer access to this dashboard.</CardDescription></CardHeader>
          <CardContent className="flex flex-col divide-y p-0">
            {open.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                <div className="min-w-0 flex-1"><p className="font-medium">@{r.username} {r.full_name && <span className="text-sm font-normal text-muted-foreground">{r.full_name}</span>}</p>
                  <p className="text-sm text-muted-foreground">wants <b>{r.requested_role}</b> access · {fmtDate(r.created_at)}{r.note ? ` · “${r.note}”` : ""}</p></div>
                <Button size="sm" onClick={() => act(async () => { await hw.api.admin.decideAccess(r.id, true); await reloadAll(); }, `@${r.username} is now a ${r.requested_role}`)}>Approve</Button>
                <Button size="sm" variant="outline" onClick={() => act(async () => { await hw.api.admin.decideAccess(r.id, false); await loadReq(); }, "Declined")}>Decline</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Account status">
            {([["", "All", base.length], ["approved", "Active", count("approved")], ["pending", "Pending", count("pending")], ["blocked", "Suspended", count("blocked")]] as const).map(([k, l, n]) => (
              <Button key={k} size="sm" variant={status === k ? "secondary" : "ghost"} onClick={() => setStatus(k)} aria-pressed={status === k}>
                {l} <span className="tabular-nums text-muted-foreground">{num(n)}</span>
              </Button>
            ))}
            {filtered && <Button size="sm" variant="link" className="ml-auto" onClick={reset}>Clear filters</Button>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
            <SearchInput value={q} onChange={setQ} placeholder="Username, name, e-mail, phone…" />
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role"><option value="">Any role</option><option value="user">Observers</option><option value="reviewer">Reviewers</option><option value="admin">Admin</option></NativeSelect>
            <RegionSelect value={region} onChange={setRegion} allowAll />
            <NativeSelect value={joined} onChange={(e) => setJoined(e.target.value)} aria-label="Joined"><option value="">Joined any time</option><option value="7">Joined in the last 7 days</option><option value="30">Joined in the last 30 days</option><option value="90">Joined in the last 90 days</option><option value="365">Joined in the last year</option></NativeSelect>
            <NativeSelect value={activity} onChange={(e) => setActivity(e.target.value)} aria-label="Activity" disabled={legacy}><option value="">Any activity</option><option value="7">Active in the last 7 days</option><option value="30">Active in the last 30 days</option><option value="90">Active in the last 90 days</option><option value="-90">Inactive for 90+ days</option></NativeSelect>
          </div>
        </CardHeader>
        {users === null ? <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
          : !list.length ? <EmptyState icon={Users} title={filtered ? "No one matches these filters" : "No accounts yet"}>{filtered ? "Try a wider search or clear the filters." : "People appear here as soon as they sign up in the app."}</EmptyState> : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>User</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead className="hidden 2xl:table-cell">Home</TableHead><TableHead>Joined</TableHead><TableHead>Last active</TableHead>
              <TableHead className="text-right">Checklists</TableHead><TableHead className="text-right">Observations</TableHead><TableHead className="text-right">Road-kills</TableHead><TableHead className="hidden w-8 2xl:table-cell" />
            </TableRow></TableHeader>
            <TableBody>
              {list.map((u) => (
                <TableRow key={u.id} className="cursor-pointer" data-state={openId === u.id ? "selected" : undefined} onClick={() => setOpenId(u.id)}>
                  <TableCell className="max-w-[18rem]">
                    <span className="font-medium">@{u.username}</span>
                    {u.access_request && <Badge variant="outline" className="ml-2 font-normal">wants {u.access_request}</Badge>}
                    <span className="block truncate text-xs text-muted-foreground">{[u.full_name, u.email].filter(Boolean).join(" · ")}</span>
                  </TableCell>
                  <TableCell><RoleBadge u={u} /></TableCell>
                  <TableCell><StatusBadge status={u.status} /></TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm 2xl:table-cell">{u.home_region ? regionName(u.home_region) : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{fmtDate(u.created_at || undefined)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm" title={u.last_active_at ? fmtDateTime(u.last_active_at) : undefined}>{legacy ? "—" : activeText(u.last_active_at)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(u.checklists)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(u.observations)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(u.roadkills)}</TableCell>
                  <TableCell className="hidden text-muted-foreground 2xl:table-cell"><ChevronRight className="size-4" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {users !== null && list.length > 0 && <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Showing {num(list.length)} of {num(all.length)} accounts</p>}
      </Card>
      <Sheet open={!!openId} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {openId && <UserDrawer key={openId} row={all.find((u) => u.id === openId)} id={openId} legacy={legacy} onChanged={load} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/* ───────── one person ───────── */
function UserDrawer({ id, row, legacy, onChanged }: { id: string; row?: AdminUser; legacy: boolean; onChanged: () => Promise<void> }) {
  const { hw, packs, regionName } = useData();
  const act = useAction();
  const [d, setD] = React.useState<UserDetail | null>(null);
  const [suspending, setSuspending] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [note, setNote] = React.useState("");
  const [grant, setGrant] = React.useState(false);
  const load = React.useCallback(async () => {
    if (legacy) return;
    const r = await hw.api.admin.userDetail(id); setD(r); setNote(r.profile.admin_note || "");
  }, [hw, id, legacy]);
  React.useEffect(() => { load().catch(() => setD(null)); }, [load]);
  const u = d?.profile || row;
  if (!u) return <div className="space-y-3 pt-8"><Skeleton className="h-8 w-48" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>;
  const owner = u.is_owner || u.role === "admin";
  const done = async () => { await Promise.all([load(), onChanged()]); };
  const run = (fn: () => Promise<unknown>, msg: string) => act(async () => { await fn(); await done(); }, msg);
  const fact = (k: string, v: React.ReactNode) => <><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 truncate">{v || <span className="text-muted-foreground">—</span>}</dd></>;

  return (
    <div className="flex flex-col gap-5">
      <SheetHeader className="pr-8">
        <div className="flex flex-wrap items-center gap-2"><RoleBadge u={u} /><StatusBadge status={u.status} /></div>
        <SheetTitle className="text-xl">@{u.username}</SheetTitle>
        <SheetDescription>{[u.full_name, u.email, u.phone].filter(Boolean).join(" · ") || "No name or contact given"}</SheetDescription>
      </SheetHeader>

      {u.status === "blocked" && (
        <div className="rounded-lg bg-destructive/10 p-3 text-sm">
          <p className="font-medium text-destructive">Suspended{u.suspended_at ? ` on ${fmtDate(u.suspended_at)}` : ""}</p>
          {u.suspended_reason && <p className="mt-0.5">{u.suspended_reason}</p>}
          <p className="mt-1 text-xs text-muted-foreground">The account cannot sign in or submit records. Its existing records are kept.</p>
        </div>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        {fact("Home region", u.home_region ? regionName(u.home_region) : "")}
        {fact("Joined", fmtDate(u.created_at || undefined))}
        {fact("Last active", u.last_active_at ? `${fmtDateTime(u.last_active_at)}${Date.now() - +new Date(u.last_active_at) < 7 * DAY ? ` (${timeAgo(u.last_active_at)})` : ""}` : legacy ? "" : "never")}
        {d && fact("Friends", `follows ${num(d.following)} · ${num(d.followers)} followers`)}
        {u.role === "reviewer" && fact("Reviews made", num(u.reviews_done))}
      </dl>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Checklists", u.checklists], ["Observations", u.observations], ["Road-kills", u.roadkills], ["Rescues", u.rescues]] as const).map(([l, n]) => (
          <div key={l} className="rounded-lg bg-muted/50 px-3 py-2.5"><p className="text-xs text-muted-foreground">{l}</p><p className="text-lg font-semibold tabular-nums">{num(n)}</p></div>
        ))}
      </div>
      {u.pending_reviews > 0 && <p className="-mt-3 text-xs text-muted-foreground">{num(u.pending_reviews)} of their observations are awaiting review.</p>}

      {/* actions */}
      {owner ? <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">This is the platform owner’s account. It is always the Admin and cannot be suspended from the dashboard.</p> : (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Account</h3>
          <div className="flex flex-wrap gap-2">
            {u.status === "pending" && <Button size="sm" onClick={() => run(() => hw.api.admin.setUserStatus(u.id, "approved"), `@${u.username} approved`)}><UserCheck /> Approve</Button>}
            {u.status === "blocked" && <Button size="sm" onClick={() => run(() => hw.api.admin.setUserStatus(u.id, "approved"), `@${u.username} reinstated`)}><UserCheck /> Reinstate</Button>}
            {u.status !== "blocked" && !suspending && <Button size="sm" variant="outline" className="hover:text-destructive" onClick={() => setSuspending(true)}><UserX /> Suspend…</Button>}
            {u.role === "user" && <Button size="sm" variant="outline" onClick={() => run(() => hw.api.admin.setUserRole(u.id, "reviewer"), `@${u.username} is now a reviewer`)}><ShieldCheck /> Make reviewer</Button>}
            {u.role === "reviewer" && <Button size="sm" variant="outline" onClick={() => { if (confirm(`Revoke reviewer access for @${u.username}?`)) run(() => hw.api.admin.setUserRole(u.id, "user"), "Reviewer role revoked"); }}><ShieldOff /> Revoke reviewer</Button>}
            <Button size="sm" variant="outline" onClick={() => setGrant(true)}><Gift /> Grant pack</Button>
          </div>
          {suspending && (
            <div className="flex flex-col gap-2 rounded-lg border p-3">
              <Label htmlFor="sus-reason">Reason for the suspension</Label>
              <Textarea id="sus-reason" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. repeated fake records after a warning" autoFocus />
              <p className="text-xs text-muted-foreground">Kept with the account and in the audit log. Not shown to the user.</p>
              <div className="flex gap-2">
                <Button size="sm" variant="destructive" disabled={!reason.trim()} onClick={() => run(async () => { await hw.api.admin.setUserStatus(u.id, "blocked", reason.trim()); setSuspending(false); setReason(""); }, `@${u.username} suspended`)}>Suspend account</Button>
                <Button size="sm" variant="ghost" onClick={() => { setSuspending(false); setReason(""); }}>Cancel</Button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Packs</h3>
        {u.packs.length ? (
          <div className="flex flex-wrap gap-1.5">
            {u.packs.map((e) => (
              <Badge key={e.id} variant="secondary" className="gap-1.5 font-normal">
                <PackDot color={packs.find((p) => p.id === e.pack)?.color} /> {packs.find((p) => p.id === e.pack)?.name || e.pack} · {regionName(e.region)}
                {e.valid_until && <span className="text-muted-foreground">until {fmtDate(e.valid_until)}</span>}
                <button aria-label="Revoke pack" className="hover:text-destructive" onClick={() => { if (confirm("Revoke this pack now?")) run(() => hw.api.admin.revoke(e.id), "Pack revoked"); }}><X className="size-3" /></button>
              </Badge>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">No active packs.</p>}
      </section>

      {!legacy && (
        <section className="flex flex-col gap-2">
          <Label htmlFor="adm-note" className="text-sm font-semibold">Admin note</Label>
          <Textarea id="adm-note" rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Private to you, e.g. where you met them or what they work on" />
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={!d || note === (d.profile.admin_note || "")} onClick={() => run(() => hw.api.admin.setUserNote(u.id, note), "Note saved")}>Save note</Button>
            <span className="text-xs text-muted-foreground">Never shown to the user.</span>
          </div>
        </section>
      )}

      {d && (
        <Tabs defaultValue="obs">
          <TabsList className="w-full justify-start">
            <TabsTrigger value="obs">Observations</TabsTrigger>
            <TabsTrigger value="trips">Checklists</TabsTrigger>
            {d.roadkill_logger.length > 0 && <TabsTrigger value="rk">Road-kill logger</TabsTrigger>}
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="obs">
            {!d.observations.length ? <p className="text-sm text-muted-foreground">No observations yet.</p> : (
              <ul className="divide-y text-sm">
                {d.observations.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate"><span className="font-medium">{o.common_name || o.species_text || "Unidentified"}</span>{o.count > 1 && <span className="text-muted-foreground"> ×{o.count}</span>}
                        {o.mortality === "roadkill" && <Badge variant="outline" className="ml-2 font-normal">road-kill</Badge>}
                        {o.privacy !== "public" && <Badge variant="outline" className="ml-1 font-normal">{o.privacy}</Badge>}</p>
                      <p className="truncate text-xs text-muted-foreground">{fmtDate(o.observed_at)}{o.place ? ` · ${o.place}` : ""}</p>
                    </div>
                    <ReviewBadge status={o.review_status} />
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="trips">
            {!d.checklists.length ? <p className="text-sm text-muted-foreground">No checklists yet.</p> : (
              <ul className="divide-y text-sm">
                {d.checklists.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{t.title || t.location_name || hw.SURVEY_TYPES[t.survey_type] || "Checklist"}</p>
                      <p className="truncate text-xs text-muted-foreground">{fmtDateTime(t.started_at)}{t.place ? ` · ${t.place}` : ""}{t.distance_km ? ` · ${t.distance_km} km` : ""}</p>
                    </div>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{num(t.records)} records{t.roadkills ? ` · ${t.roadkills} road-kill` : ""}</span>
                    {t.status !== "completed" && <Badge variant="outline" className="font-normal">{t.status}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="rk">
            <ul className="divide-y text-sm">
              {d.roadkill_logger.map((r) => (
                <li key={r.id} className="py-2"><span className="font-medium">{r.common_name || r.species_text || "Unidentified"}</span>{r.count > 1 && <span className="text-muted-foreground"> ×{r.count}</span>}
                  <span className="block text-xs text-muted-foreground">{fmtDate(r.observed_at)}{r.place ? ` · ${r.place}` : ""}{r.condition ? ` · ${r.condition}` : ""}</span></li>
              ))}
            </ul>
          </TabsContent>
          <TabsContent value="history">
            {!d.history.length ? <p className="text-sm text-muted-foreground">No changes to this account yet.</p> : (
              <ol className="flex flex-col gap-2.5 text-sm">
                {d.history.map((h) => (
                  <li key={h.id} className="flex gap-3">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
                    <div className="min-w-0"><p>{historyText(h)}</p><p className="text-xs text-muted-foreground">{fmtDateTime(h.at)} · {h.actor_name ? `@${h.actor_name}` : "system"}</p></div>
                  </li>
                ))}
              </ol>
            )}
          </TabsContent>
        </Tabs>
      )}
      {grant && <GrantDialog user={u} onClose={() => setGrant(false)} onDone={done} />}
    </div>
  );
}

function historyText(h: UserDetail["history"][number]) {
  const n = (h.new_row || {}) as Record<string, string>, o = (h.old_row || {}) as Record<string, string>;
  if (h.tbl === "user_moderation") {
    if (h.action === "SUSPEND") return `Suspended: ${n.reason || "no reason given"}`;
    if (h.action === "REINSTATE") return "Reinstated";
    if (h.action === "NOTE") return "Admin note updated";
  }
  if (h.tbl === "profiles") {
    const parts = [];
    if (o.role !== n.role) parts.push(`role ${ROLE_LABEL[o.role] || o.role} → ${ROLE_LABEL[n.role] || n.role}`);
    if (o.status !== n.status) parts.push(`status ${STATUS_LABEL[o.status] || o.status} → ${STATUS_LABEL[n.status] || n.status}`);
    return parts.length ? parts.join(", ") : "Profile changed";
  }
  if (h.tbl === "entitlements") {
    const r = h.new_row ? n : o;
    return `${h.action === "INSERT" ? "Pack granted" : h.action === "DELETE" ? "Pack removed" : "Pack changed"}: ${r.pack_id} @ ${r.region_code}${r.source ? ` (${r.source})` : ""}`;
  }
  return `${h.tbl} ${h.action.toLowerCase()}`;
}

export function GrantDialog({ user, onClose, onDone }: { user: Pick<Profile, "id" | "username" | "full_name">; onClose: () => void; onDone: () => Promise<void> }) {
  const { packs, hw } = useData();
  const act = useAction();
  const [pack, setPack] = React.useState(packs[0]?.id || "snakes");
  const [region, setRegion] = React.useState(hw.C.DEFAULT_REGION || "IN");
  const [days, setDays] = React.useState("365");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Grant a pack to @{user.username}</DialogTitle><DialogDescription>No payment is taken. Leave days empty for lifetime access.</DialogDescription></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label htmlFor="g-pack">Pack</Label><NativeSelect id="g-pack" value={pack} onChange={(e) => setPack(e.target.value)}>{packs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></div>
          <div className="grid gap-1.5"><Label htmlFor="g-reg">Region</Label><RegionSelect id="g-reg" value={region} onChange={setRegion} /></div>
          <div className="grid gap-1.5"><Label htmlFor="g-days">Days</Label><Input id="g-days" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => act(async () => { await hw.api.admin.grant(user.id, pack, region, days ? +days : null); await onDone(); onClose(); }, "Pack granted")}><Gift /> Grant</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
