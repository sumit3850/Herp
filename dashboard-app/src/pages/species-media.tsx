import * as React from "react";
import { FileText, Film, Image as ImageIcon, Link2, Music, Trash2, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAction, useData } from "@/lib/store";
import type { Species } from "@/lib/hw";
import { safeUrl } from "@/lib/format";

export type MediaKind = "image" | "video" | "audio" | "paper";
export interface SpeciesMedia { id: string; species_id: string; kind: MediaKind; url: string; storage_path: string; title: string; caption: string; credit: string; license: string; citation: string; doi: string; year: number | null; sort: number; added_by: string | null; created_at: string }

const KINDS: Record<MediaKind, { label: string; icon: typeof ImageIcon; accept: string; hint: string }> = {
  image: { label: "Photo", icon: ImageIcon, accept: "image/*", hint: "Reference photo shown in the species gallery. Easier on the Photos page: drag several in at once, they are resized for the app, and you can pick the cover." },
  video: { label: "Video", icon: Film, accept: "video/*", hint: "Upload an MP4/WebM, or paste a YouTube link." },
  audio: { label: "Call (audio)", icon: Music, accept: "audio/*", hint: "Frog calls etc. (MP3/M4A/WAV/OGG)." },
  paper: { label: "Research paper", icon: FileText, accept: "application/pdf", hint: "Upload the PDF (if the licence allows) or link to the publisher / DOI." },
};
const MAX_MB = 50;

export function MediaDialog({ species, onClose }: { species: Species; onClose: () => void }) {
  const { hw, me, isAdmin } = useData();
  const act = useAction();
  const api = hw.api as unknown as { speciesMedia(id: string): Promise<SpeciesMedia[]>; admin: { uploadSpeciesFile(f: File, id: string): Promise<{ url: string; storage_path: string }>; addMedia(m: Partial<SpeciesMedia>): Promise<SpeciesMedia>; deleteMedia(id: string): Promise<void> } };
  const [items, setItems] = React.useState<SpeciesMedia[] | null>(null);
  const [kind, setKind] = React.useState<MediaKind>("image");
  const [file, setFile] = React.useState<File | null>(null);
  const [f, setF] = React.useState({ url: "", title: "", caption: "", credit: "", license: "", citation: "", doi: "", year: "" });
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const load = React.useCallback(async () => { try { setItems(await api.speciesMedia(species.id)); } catch { setItems([]); } }, [api, species.id]);
  React.useEffect(() => { load(); }, [load]);
  const reset = () => { setFile(null); setF({ url: "", title: "", caption: "", credit: "", license: "", citation: "", doi: "", year: "" }); if (fileRef.current) fileRef.current.value = ""; };
  const add = async () => {
    if (!file && !f.url.trim() && !(kind === "paper" && f.doi.trim())) return alert("Choose a file or paste a link.");
    if (file && file.size > MAX_MB * 1024 * 1024) return alert(`Files up to ${MAX_MB} MB.`);
    if (kind === "paper" && !f.title.trim()) return alert("Give the paper a title.");
    setBusy(true);
    await act(async () => {
      let url = f.url.trim(), storage_path = "";
      if (file) ({ url, storage_path } = await api.admin.uploadSpeciesFile(file, species.id));
      if (!url && f.doi.trim()) url = f.doi.trim().startsWith("http") ? f.doi.trim() : `https://doi.org/${f.doi.trim()}`;
      if (!/^https?:\/\//.test(url)) throw new Error("Links must start with http:// or https://");
      await api.admin.addMedia({ species_id: species.id, kind, url, storage_path, title: f.title.trim(), caption: f.caption.trim(), credit: f.credit.trim(), license: f.license.trim(),
        citation: f.citation.trim(), doi: f.doi.trim(), year: f.year ? +f.year : null, sort: (items || []).filter((x) => x.kind === kind).length });
      reset(); await load();
    }, `${KINDS[kind].label} added`);
    setBusy(false);
  };
  const K = KINDS[kind];
  const groups = (["image", "video", "audio", "paper"] as MediaKind[]).map((k) => [k, (items || []).filter((x) => x.kind === k)] as const);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Media for {species.common} <i className="font-normal text-muted-foreground">{species.sci}</i></DialogTitle>
          <DialogDescription>Photos, videos and calls appear on the species page in the field app (following the pack rules); research papers are visible to everyone. Credit the author and give a licence.</DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border p-4">
          <div className="flex flex-wrap gap-2">{(Object.keys(KINDS) as MediaKind[]).map((k) => { const Ic = KINDS[k].icon; return (
            <button key={k} type="button" onClick={() => { setKind(k); reset(); }} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${kind === k ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"}`}><Ic className="size-4" />{KINDS[k].label}</button>); })}</div>
          <p className="mt-2 text-xs text-muted-foreground">{K.hint}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="m-file">Upload a file</Label>
              <Input ref={fileRef} id="m-file" type="file" accept={K.accept} onChange={(e) => setFile(e.target.files?.[0] || null)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="m-url"><Link2 className="mr-1 inline size-3.5" />…or paste a link</Label>
              <Input id="m-url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder={kind === "video" ? "https://youtu.be/…" : "https://…"} disabled={!!file} /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="m-title">{kind === "paper" ? "Title *" : "Title"}</Label><Input id="m-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={kind === "image" ? "Adult female, dorsal view" : kind === "audio" ? "Advertisement call" : ""} /></div>
            {kind === "paper" ? <>
              <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="m-cit">Full reference</Label><Textarea id="m-cit" rows={2} value={f.citation} onChange={(e) => setF({ ...f, citation: e.target.value })} placeholder="Author A, Author B (2024). Title. Journal 12(3): 45–67." /></div>
              <div className="grid gap-1.5"><Label htmlFor="m-doi">DOI</Label><Input id="m-doi" value={f.doi} onChange={(e) => setF({ ...f, doi: e.target.value })} placeholder="10.11646/zootaxa.1234.1.1" /></div>
              <div className="grid gap-1.5"><Label htmlFor="m-year">Year</Label><Input id="m-year" type="number" min={1700} max={2100} value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></div>
            </> : <>
              <div className="grid gap-1.5"><Label htmlFor="m-credit">Credit (photographer / recordist)</Label><Input id="m-credit" value={f.credit} onChange={(e) => setF({ ...f, credit: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="m-lic">Licence</Label><NativeSelect id="m-lic" value={f.license} onChange={(e) => setF({ ...f, license: e.target.value })}>
                {["", "CC0", "CC BY 4.0", "CC BY-SA 4.0", "CC BY-NC 4.0", "CC BY-NC-SA 4.0", "All rights reserved (used with permission)"].map((l) => <option key={l} value={l}>{l || "Choose…"}</option>)}</NativeSelect></div>
              <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="m-cap">Caption / locality</Label><Input id="m-cap" value={f.caption} onChange={(e) => setF({ ...f, caption: e.target.value })} placeholder="Mount Harriet, South Andaman" /></div>
            </>}
          </div>
          <Button className="mt-3" disabled={busy} onClick={add}><Upload /> {busy ? "Uploading…" : `Add ${K.label.toLowerCase()}`}</Button>
        </div>

        {items === null ? <p className="text-sm text-muted-foreground">Loading…</p> : groups.map(([k, list]) => list.length > 0 && (
          <div key={k}>
            <h4 className="mb-2 text-sm font-semibold">{({ image: "Photos", video: "Videos", audio: "Calls", paper: "Research papers" } as const)[k]} <Badge variant="secondary">{list.length}</Badge></h4>
            <div className={k === "image" ? "grid grid-cols-3 gap-2 sm:grid-cols-4" : "flex flex-col gap-2"}>
              {list.map((m) => {
                const canDel = isAdmin || m.added_by === me.id;
                const del = canDel && <Button size="icon" variant="ghost" className="size-8 shrink-0 hover:text-destructive" title="Remove" onClick={() => { if (confirm("Remove this item?")) act(async () => { await api.admin.deleteMedia(m.id); await load(); }, "Removed"); }}><Trash2 /></Button>;
                if (k === "image") return <div key={m.id} className="relative"><a href={safeUrl(m.url)} target="_blank" rel="noreferrer"><img src={safeUrl(m.url)} alt={m.title} className="aspect-square w-full rounded-md object-cover" /></a><div className="absolute right-1 top-1 rounded-md bg-background/80">{del}</div><p className="truncate text-[11px] text-muted-foreground">{m.title || m.credit}</p></div>;
                return (
                  <div key={m.id} className="flex items-center gap-3 rounded-md border p-2">
                    <div className="min-w-0 flex-1">
                      <a href={safeUrl(m.url)} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{m.title || m.url}</a>{m.year && <span className="text-muted-foreground"> ({m.year})</span>}
                      <p className="truncate text-xs text-muted-foreground">{[m.citation, m.doi && `doi:${m.doi}`, m.credit && `© ${m.credit}`, m.license].filter(Boolean).join(" · ")}</p>
                      {k === "audio" && <audio controls preload="none" src={m.url} className="mt-1 h-8 w-full" />}
                    </div>{del}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {items && !items.length && <p className="text-sm text-muted-foreground">No media yet.</p>}
      </DialogContent>
    </Dialog>
  );
}

/* ───────── reviewer-written descriptions (shown in the app once the Admin approves) ───────── */
export interface SpeciesNote { id: string; species_id: string; author_id: string | null; author_name: string; section: string; body: string; sources: string; status: "pending" | "approved" | "rejected"; decision_note: string; created_at: string; decided_at: string | null }
export const NOTE_SECTIONS: Record<string, string> = { description: "Description", identification: "How to identify", habitat: "Habitat (where to look)", behaviour: "Behaviour", distribution: "Distribution", similar: "Similar species", notes: "Notes" };
type NotesApi = { admin: { speciesNotes(status?: string | null): Promise<SpeciesNote[]>; addSpeciesNote(n: Partial<SpeciesNote>): Promise<SpeciesNote>; updateSpeciesNote(id: string, p: Partial<SpeciesNote>): Promise<void>; decideSpeciesNote(id: string, approve: boolean, note?: string): Promise<void>; deleteSpeciesNote(id: string): Promise<void> } };
export function NotesDialog({ species, onClose }: { species: Species; onClose: () => void }) {
  const { hw, me, isAdmin } = useData();
  const act = useAction();
  const api = hw.api as unknown as NotesApi;
  const [items, setItems] = React.useState<SpeciesNote[] | null>(null);
  const [f, setF] = React.useState({ section: "description", body: "", sources: "" });
  const [editing, setEditing] = React.useState<string | null>(null); const [draft, setDraft] = React.useState("");
  const load = React.useCallback(async () => { try { setItems((await api.admin.speciesNotes()).filter((n) => n.species_id === species.id)); } catch { setItems([]); } }, [api, species.id]);
  React.useEffect(() => { load(); }, [load]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Description of {species.common} <i className="font-normal text-muted-foreground">{species.sci}</i></DialogTitle>
          <DialogDescription>Write in your own words, from the literature and field experience. It appears on the species page in the app once the Admin approves it, credited to you. Several reviewers can contribute.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-1.5"><Label htmlFor="sn-sec">Section</Label><NativeSelect id="sn-sec" value={f.section} onChange={(e) => setF({ ...f, section: e.target.value })}>{Object.entries(NOTE_SECTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></div>
          <div className="grid gap-1.5"><Label htmlFor="sn-body">Text</Label><Textarea id="sn-body" rows={6} maxLength={6000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="Size and shape, colour and pattern, scalation, how to tell it from similar species, habitat and habits in the islands…" /></div>
          <div className="grid gap-1.5"><Label htmlFor="sn-src">Sources</Label><Input id="sn-src" value={f.sources} onChange={(e) => setF({ ...f, sources: e.target.value })} placeholder="e.g. Chandramouli 2022, Zootaxa 5209; own field notes" /></div>
          <Button className="justify-self-start" disabled={f.body.trim().length < 20} onClick={() => act(async () => { await api.admin.addSpeciesNote({ species_id: species.id, ...f, body: f.body.trim() }); setF({ ...f, body: "", sources: "" }); await load(); }, isAdmin ? "Saved: approve it below to publish" : "Sent to the Admin for approval")}>Submit for approval</Button>
        </div>
        {items === null ? <p className="text-sm text-muted-foreground">Loading…</p> : !items.length ? <p className="text-sm text-muted-foreground">No descriptions yet.</p> : (
          <div className="flex flex-col gap-3">
            {isAdmin && items.filter((n) => n.status === "pending").length > 1 && <Button size="sm" variant="secondary" className="justify-self-start self-start" onClick={() => { const p = items.filter((n) => n.status === "pending"); if (confirm(`Approve all ${p.length} pending sections of this species? Read them first: they appear in the app at once.`)) act(async () => { for (const n of p) await api.admin.decideSpeciesNote(n.id, true); await load(); }, "Approved: now shown in the app"); }}>Approve all pending ({items.filter((n) => n.status === "pending").length})</Button>}
            {items.map((n) => (
              <div key={n.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs"><Badge variant={n.status === "approved" ? "success" : n.status === "rejected" ? "destructive" : "secondary"}>{n.status}</Badge><b>{NOTE_SECTIONS[n.section] || n.section}</b><span className="text-muted-foreground">by {/\s/.test(n.author_name) ? n.author_name : "@" + (n.author_name || "reviewer")}</span></div>
                {editing === n.id
                  ? <div className="mt-2 grid gap-2"><Textarea rows={6} maxLength={6000} value={draft} onChange={(e) => setDraft(e.target.value)} /><div className="flex gap-2"><Button size="sm" disabled={draft.trim().length < 20} onClick={() => act(async () => { await api.admin.updateSpeciesNote(n.id, { body: draft.trim() }); setEditing(null); await load(); }, "Saved")}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div><p className="text-xs text-muted-foreground">One point per line for "How to identify" and "Similar species"; start a comparison with "vs Common name (Scientific name):".</p></div>
                  : <p className="mt-2 whitespace-pre-wrap text-sm">{n.body}</p>}
                {n.sources && <p className="mt-1 text-xs text-muted-foreground">Sources: {n.sources}</p>}
                {n.decision_note && <p className="mt-1 text-xs">Admin: {n.decision_note}</p>}
                <div className="mt-2 flex gap-2">
                  {(isAdmin || (n.author_id === me.id && n.status === "pending")) && editing !== n.id && <Button size="sm" variant="outline" onClick={() => { setEditing(n.id); setDraft(n.body); }}>Edit</Button>}
                  {isAdmin && n.status !== "approved" && <Button size="sm" onClick={() => act(async () => { await api.admin.decideSpeciesNote(n.id, true); await load(); }, "Approved: now shown in the app")}>Approve</Button>}
                  {isAdmin && n.status === "pending" && <Button size="sm" variant="outline" onClick={() => { const why = prompt("Note to the reviewer (optional)") ?? ""; act(async () => { await api.admin.decideSpeciesNote(n.id, false, why); await load(); }, "Rejected"); }}>Reject</Button>}
                  {(isAdmin || (n.author_id === me.id && n.status === "pending")) && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { if (confirm("Delete this description?")) act(async () => { await api.admin.deleteSpeciesNote(n.id); await load(); }, "Deleted"); }}><Trash2 /></Button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
