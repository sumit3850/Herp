import * as React from "react";
import { GitMerge, Plus, ShieldAlert, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, IucnBadge, PageHeader, RegionSelect, SearchInput } from "@/components/common";
import { useAction, useData } from "@/lib/store";
import { fmtDate, num } from "@/lib/format";
import type { RetaxonResult, SensitivityRow, SpeciesSynonym } from "@/lib/hw";

const dbBehind = (m: string) => /species_sensitivity_list|species_synonyms|admin_retaxon|schema cache|does not exist/i.test(m);

export function TaxonomyPage() {
  const { isAdmin } = useData();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Taxonomy" description={isAdmin
        ? "Sensitive species, synonyms and taxonomic changes. Every change is in the audit log."
        : "Read-only for reviewers: use Proposals to suggest a change."} />
      <Tabs defaultValue="sensitive">
        <TabsList>
          <TabsTrigger value="sensitive">Sensitive species</TabsTrigger>
          <TabsTrigger value="synonyms">Synonyms</TabsTrigger>
          <TabsTrigger value="merge">Merge / split</TabsTrigger>
        </TabsList>
        <TabsContent value="sensitive"><SensitiveTab /></TabsContent>
        <TabsContent value="synonyms"><SynonymsTab /></TabsContent>
        <TabsContent value="merge"><RetaxonTab /></TabsContent>
      </Tabs>
    </div>
  );
}

/* ───────── sensitive species ───────── */
function SensitiveTab() {
  const { hw, isAdmin, reload } = useData();
  const act = useAction();
  const [rows, setRows] = React.useState<SensitivityRow[] | null>(null);
  const [err, setErr] = React.useState("");
  const [q, setQ] = React.useState("");
  const [only, setOnly] = React.useState(true);
  const load = React.useCallback(async () => {
    try { setRows(await hw.api.admin.speciesSensitivity()); setErr(""); }
    catch (e) { const m = (e as Error).message; setErr(dbBehind(m) ? "The database is older than the dashboard: re-run supabase/setup.sql (v12)." : m); setRows([]); }
  }, [hw]);
  React.useEffect(() => { load(); }, [load]);
  const save = (r: SensitivityRow, trade: boolean, override: boolean | null) =>
    act(async () => { await hw.api.admin.setSpeciesSensitivity(r.id, trade, override); await load(); await reload(["catalog"]); }, "Saved");
  const ql = q.trim().toLowerCase();
  const shown = (rows || []).filter((r) => (!only || r.sensitive || r.trade_risk || r.sensitive_override !== null) && (!ql || `${r.common_name} ${r.scientific_name}`.toLowerCase().includes(ql)));
  const nSens = (rows || []).filter((r) => r.sensitive).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><ShieldAlert className="size-4" /> Sensitive species ({num(nSens)})</CardTitle>
        <CardDescription>A species is sensitive automatically when its IUCN category is CR, EN or VU or it is at risk from trade; the Admin can override either way. Their public locations are always generalised to ~11 km (place names and notes hidden), they can be embargoed (Settings), and their records need two reviewers.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput className="w-64" value={q} onChange={setQ} placeholder="Search species…" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="custom-checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Sensitive, trade-risk or overridden only</label>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        {rows && shown.length === 0 ? <EmptyState icon={ShieldAlert} title="No species match" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Species</TableHead><TableHead>IUCN</TableHead><TableHead>Why</TableHead><TableHead>Trade risk</TableHead><TableHead>Rule</TableHead><TableHead>Two reviewers</TableHead></TableRow></TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><span className="font-medium">{r.common_name}</span> <i className="block text-xs text-muted-foreground">{r.scientific_name}</i></TableCell>
                  <TableCell><IucnBadge code={r.iucn} /></TableCell>
                  <TableCell>{r.sensitive ? <Badge variant="warning">{r.reason || "Sensitive"}</Badge> : <span className="text-sm text-muted-foreground">{r.reason || "Not sensitive"}</span>}</TableCell>
                  <TableCell><input type="checkbox" className="custom-checkbox" aria-label={`Trade risk: ${r.common_name}`} disabled={!isAdmin} checked={r.trade_risk} onChange={(e) => save(r, e.target.checked, r.sensitive_override)} /></TableCell>
                  <TableCell>
                    <NativeSelect className="h-8 w-44" aria-label={`Sensitivity rule: ${r.common_name}`} disabled={!isAdmin} value={r.sensitive_override === null ? "auto" : r.sensitive_override ? "yes" : "no"}
                      onChange={(e) => save(r, r.trade_risk, e.target.value === "auto" ? null : e.target.value === "yes")}>
                      <option value="auto">Automatic</option><option value="yes">Always sensitive</option><option value="no">Never sensitive</option>
                    </NativeSelect>
                  </TableCell>
                  <TableCell>{r.two_reviewers ? <Badge variant="secondary">Required</Badge> : <span className="text-sm text-muted-foreground">No</span>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/* ───────── synonyms ───────── */
function SpeciesPick({ id, value, onChange, exclude }: { id: string; value: string; onChange: (v: string) => void; exclude?: string }) {
  const { species } = useData();
  const list = React.useMemo(() => species.slice().sort((a, b) => a.sci.localeCompare(b.sci)), [species]);
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a species…</option>
      {list.filter((s) => s.id !== exclude).map((s) => <option key={s.id} value={s.id}>{s.sci} · {s.common}</option>)}
    </NativeSelect>
  );
}

function SynonymsTab() {
  const { hw, isAdmin, spById } = useData();
  const act = useAction();
  const [rows, setRows] = React.useState<SpeciesSynonym[] | null>(null);
  const [err, setErr] = React.useState("");
  const [q, setQ] = React.useState("");
  const [f, setF] = React.useState({ synonym: "", species_id: "", source: "", note: "" });
  const load = React.useCallback(async () => {
    try { setRows(await hw.api.admin.synonyms()); setErr(""); }
    catch (e) { const m = (e as Error).message; setErr(dbBehind(m) ? "The database is older than the dashboard: re-run supabase/setup.sql (v12)." : m); setRows([]); }
  }, [hw]);
  React.useEffect(() => { load(); }, [load]);
  const ql = q.trim().toLowerCase();
  const shown = (rows || []).filter((r) => !ql || `${r.synonym} ${spById[r.species_id]?.sci} ${spById[r.species_id]?.common}`.toLowerCase().includes(ql));
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="text-base">Synonyms ({num(rows?.length || 0)})</CardTitle>
          <CardDescription>Older or alternative scientific names. Imports, searches and GBIF checks match them to the accepted species.</CardDescription></CardHeader>
        <CardContent className="grid gap-3">
          <SearchInput className="w-64" value={q} onChange={setQ} placeholder="Search names…" />
          {err && <p className="text-sm text-destructive">{err}</p>}
          {rows && shown.length === 0 ? <EmptyState icon={GitMerge} title="No synonyms" /> : (
            <Table>
              <TableHeader><TableRow><TableHead>Synonym</TableHead><TableHead>Accepted species</TableHead><TableHead>Source</TableHead><TableHead>Added</TableHead>{isAdmin && <TableHead />}</TableRow></TableHeader>
              <TableBody>
                {shown.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="italic">{r.synonym}{r.note && <span className="block text-xs not-italic text-muted-foreground">{r.note}</span>}</TableCell>
                    <TableCell><i>{spById[r.species_id]?.sci || r.species_id}</i><span className="block text-xs text-muted-foreground">{spById[r.species_id]?.common}</span></TableCell>
                    <TableCell className="text-sm">{r.source || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{fmtDate(r.created_at)}</TableCell>
                    {isAdmin && <TableCell className="text-right"><Button size="icon" variant="ghost" className="size-8 text-destructive" title="Delete" onClick={() => { if (confirm(`Delete the synonym ${r.synonym}?`)) act(async () => { await hw.api.admin.deleteSynonym(r.id); await load(); }, "Deleted"); }}><Trash2 /></Button></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {isAdmin && (
        <Card>
          <CardHeader><CardTitle className="text-base">Add a synonym</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-1.5"><Label htmlFor="syn-name">Synonym (scientific name)</Label><Input id="syn-name" className="italic" value={f.synonym} onChange={(e) => setF({ ...f, synonym: e.target.value })} placeholder="Genus species" /></div>
            <div className="grid gap-1.5"><Label htmlFor="syn-sp">Accepted species</Label><SpeciesPick id="syn-sp" value={f.species_id} onChange={(species_id) => setF({ ...f, species_id })} /></div>
            <div className="grid gap-1.5"><Label htmlFor="syn-src">Source</Label><Input id="syn-src" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="Reptile Database, GBIF Backbone, paper…" /></div>
            <div className="grid gap-1.5"><Label htmlFor="syn-note">Note</Label><Textarea id="syn-note" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
            <Button disabled={!f.synonym.trim() || !f.species_id} onClick={() => act(async () => { await hw.api.admin.addSynonym({ ...f, synonym: f.synonym.trim() }); setF({ synonym: "", species_id: "", source: "", note: "" }); await load(); }, "Synonym added")}><Plus /> Add synonym</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ───────── merge / split ───────── */
function RetaxonTab() {
  const { hw, isAdmin, spById, reload } = useData();
  const act = useAction();
  const [f, setF] = React.useState({ from: "", to: "", mode: "merge" as "merge" | "split", region: "", note: "", addSynonym: true });
  const [last, setLast] = React.useState<RetaxonResult | null>(null);
  const a = spById[f.from], b = spById[f.to];
  const submit = () => {
    if (f.mode === "split" && !f.region) return alert("A split moves the records of one region: choose the region.");
    const what = f.mode === "merge"
      ? `Merge ${a?.sci} into ${b?.sci}?\n\nEvery record, checklist entry, bookmark, photo and note moves to ${b?.sci}; ${a?.sci} is unpublished${f.addSynonym ? " and kept as a synonym" : ""}.`
      : `Split: move the ${a?.sci} records in ${f.region} to ${b?.sci}?\n\nChecklist entries in that region move too; ${a?.sci} stays for the other regions.`;
    if (!confirm(`${what}\n\nThe observers' original identifications are kept, and each record gets a "taxonomy change" entry in its review history.`)) return;
    act(async () => {
      const r = await hw.api.admin.retaxon(f.from, f.to, f.mode, f.mode === "split" ? f.region : null, f.note, f.addSynonym);
      setLast(r); await reload(); setF({ ...f, from: "", to: "", note: "" });
    }, f.mode === "merge" ? "Species merged" : "Species split");
  };
  if (!isAdmin) return <Card><EmptyState icon={GitMerge} title="Admin only">Merging and splitting species is done by the Admin. Use Proposals to suggest a taxonomic change.</EmptyState></Card>;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><GitMerge className="size-4" /> Merge or split species</CardTitle>
          <CardDescription>Use after a published taxonomic change. Add the new species first (Species page) when it is not in the catalogue yet.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="rt-mode">Change</Label>
            <NativeSelect id="rt-mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as "merge" | "split" })}>
              <option value="merge">Merge: one species is now part of another (lumped, or renamed)</option>
              <option value="split">Split: populations in one region are now a different species</option>
            </NativeSelect></div>
          <div className="grid gap-1.5"><Label htmlFor="rt-from">{f.mode === "merge" ? "Old species (goes away)" : "Species being split"}</Label><SpeciesPick id="rt-from" value={f.from} onChange={(from) => setF({ ...f, from })} exclude={f.to} /></div>
          <div className="grid gap-1.5"><Label htmlFor="rt-to">{f.mode === "merge" ? "Accepted species (records move here)" : "New species for the region"}</Label><SpeciesPick id="rt-to" value={f.to} onChange={(to) => setF({ ...f, to })} exclude={f.from} /></div>
          {f.mode === "split" && <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="rt-reg">Region whose records move (with its islands / districts)</Label><RegionSelect id="rt-reg" value={f.region} onChange={(region) => setF({ ...f, region })} allowAll /></div>}
          <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="rt-note">Reason and reference (shown in each record's review history)</Label><Textarea id="rt-note" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Author et al. (2025) Zootaxa 1234: 1–20" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="custom-checkbox" checked={f.addSynonym} onChange={(e) => setF({ ...f, addSynonym: e.target.checked })} /> Keep the old name as a synonym of the accepted species</label>
          <Button className="justify-self-start" disabled={!f.from || !f.to || !f.note.trim()} onClick={submit}><GitMerge /> {f.mode === "merge" ? "Merge species" : "Split records"}</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">What happens</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm text-muted-foreground">
          <p>Observations, road-kill records and rescues move to the accepted species. Each observation keeps the name it was entered as (<i>original identification</i>) and gets a “taxonomy change” entry in its review history.</p>
          <p>The change is written to the audit log with the counts. Verified records stay verified.</p>
          {last && (
            <div className="mt-2 rounded-md border p-3 text-foreground">
              <p className="font-medium">Last change: {last.mode} {spById[last.from]?.sci || last.from} → {spById[last.to]?.sci || last.to}</p>
              <p className="text-xs">{num(last.observations)} observations · {num(last.roadkill_records)} road-kill records · {num(last.rescues)} rescues · {num(last.checklist_entries)} checklist entries{last.synonym_added ? " · synonym added" : ""}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
