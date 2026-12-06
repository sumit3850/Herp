import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Images, Pencil, Star, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { EmptyState, PageHeader, RegionSelect, SearchInput } from "@/components/common";
import { useAction, useData, useToast } from "@/lib/store";
import { kb, shrinkPhoto } from "@/lib/image";
import { safeUrl } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ChecklistEntry, Species } from "@/lib/hw";
import type { SpeciesMedia } from "@/pages/species-media";

/* Reviewer reference photos, pack by pack. Identities on HerpWatch are confirmed by each pack's
 * reviewers, so their photos are the main images in the app (iNaturalist only fills gaps). */

type Photo = SpeciesMedia & { is_cover?: boolean; pack_code?: string | null };
type PhotoApi = {
  admin: {
    mediaFor(ids: string[], kind?: string): Promise<Photo[]>;
    uploadSpeciesFile(f: File, id: string): Promise<{ url: string; storage_path: string }>;
    addMedia(m: Partial<Photo>): Promise<Photo>;
    updateMedia(id: string, patch: Partial<Photo>): Promise<void>;
    deleteMedia(id: string): Promise<void>;
    setCover(id: string, on?: boolean): Promise<void>;
  };
};
export const PHOTO_LICENCES = ["CC BY 4.0", "CC BY-NC 4.0", "CC BY-SA 4.0", "CC BY-NC-SA 4.0", "CC0", "All rights reserved (used with permission)"];
const BLUE = "#2b5d8c";
type Filter = "all" | "none" | "has" | "mine";
interface Defaults { credit: string; license: string; packOnly: boolean }

const order = (a: Photo, b: Photo) => Number(!!b.is_cover) - Number(!!a.is_cover) || a.sort - b.sort || a.created_at.localeCompare(b.created_at);

export function PhotosPage({ initialRegion }: { initialRegion?: string }) {
  const { hw, me, isAdmin, spById, regionName } = useData();
  const api = hw.api as unknown as PhotoApi;
  const act = useAction();
  const toast = useToast();
  const [region, setRegion] = React.useState(initialRegion || hw.C.DEFAULT_REGION || "IN-AN");
  const [entries, setEntries] = React.useState<ChecklistEntry[] | null>(null);
  const [media, setMedia] = React.useState<Photo[]>([]);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const [busy, setBusy] = React.useState<Record<string, string>>({});
  const [editing, setEditing] = React.useState<Photo | null>(null);
  const defKey = `hw_photo_defaults_${me.id}`;
  const [defs, setDefs] = React.useState<Defaults>(() => {
    try { const d = JSON.parse(localStorage.getItem(defKey) || "null"); if (d && typeof d.credit === "string") return { credit: d.credit, license: d.license || "CC BY 4.0", packOnly: !!d.packOnly }; } catch { /* ignore */ }
    return { credit: me.full_name || me.username, license: "CC BY 4.0", packOnly: false };
  });
  const saveDefs = (d: Defaults) => { setDefs(d); try { localStorage.setItem(defKey, JSON.stringify(d)); } catch { /* ignore */ } };

  const load = React.useCallback(async () => {
    const e = await hw.api.admin.checklistEntries(region);
    setEntries(e);
    setMedia(e.length ? await api.admin.mediaFor(e.map((x) => x.species_id)) : []);
  }, [hw, api, region]);
  React.useEffect(() => { setEntries(null); setMedia([]); load().catch((e) => { toast((e as Error).message, "error"); setEntries([]); }); }, [load, toast]);
  const reloadSpecies = async (sid: string) => {
    const fresh = await api.admin.mediaFor([sid]);
    setMedia((m) => [...m.filter((x) => x.species_id !== sid), ...fresh]);
  };

  // stop the browser from opening a photo dropped next to a row
  React.useEffect(() => {
    const stop = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", stop); window.addEventListener("drop", stop);
    return () => { window.removeEventListener("dragover", stop); window.removeEventListener("drop", stop); };
  }, []);

  const bySp = React.useMemo(() => {
    const m: Record<string, Photo[]> = {};
    for (const x of media) if (!x.pack_code || x.pack_code === region) (m[x.species_id] ||= []).push(x);
    for (const k in m) m[k].sort(order);
    return m;
  }, [media, region]);

  const rows = (entries || [])
    .map((e) => ({ e, s: spById[e.species_id], photos: bySp[e.species_id] || [] }))
    .filter((r): r is { e: ChecklistEntry; s: Species; photos: Photo[] } => !!r.s)
    .sort((a, b) => (a.e.sort ?? 1e9) - (b.e.sort ?? 1e9) || a.s.common.localeCompare(b.s.common));
  const withPhoto = rows.filter((r) => r.photos.length).length;
  const total = rows.reduce((n, r) => n + r.photos.length, 0);
  const mine = rows.reduce((n, r) => n + r.photos.filter((p) => p.added_by === me.id).length, 0);
  const shown = rows.filter((r) =>
    (filter === "all" || (filter === "none" ? !r.photos.length : filter === "has" ? r.photos.length > 0 : r.photos.some((p) => p.added_by === me.id)))
    && (!q || `${r.s.common} ${r.s.sci} ${r.s.family}`.toLowerCase().includes(q.toLowerCase())));

  const canEdit = (p: Photo) => isAdmin || p.added_by === me.id;

  const upload = async (s: Species, files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name));
    if (!list.length) return toast("Drop photos (JPG, PNG or WebP).", "error");
    if (!defs.credit.trim()) return toast("Fill in “Credit” first: it is shown under every photo.", "error");
    const existing = bySp[s.id] || [];
    let done = 0, bytes = 0;
    const errors: string[] = [];
    for (const [i, f] of list.entries()) {
      try {
        setBusy((b) => ({ ...b, [s.id]: `Resizing ${i + 1} of ${list.length}…` }));
        const small = await shrinkPhoto(f);
        setBusy((b) => ({ ...b, [s.id]: `Uploading ${i + 1} of ${list.length} (${kb(small.file.size)})…` }));
        const up = await api.admin.uploadSpeciesFile(small.file, s.id);
        await api.admin.addMedia({ species_id: s.id, kind: "image", url: up.url, storage_path: up.storage_path, credit: defs.credit.trim(), license: defs.license,
          title: "", caption: "", sort: existing.length + i, is_cover: !existing.length && done === 0, pack_code: defs.packOnly ? region : null });
        done++; bytes += small.file.size;
      } catch (e) { errors.push((e as Error).message); }
    }
    setBusy((b) => { const n = { ...b }; delete n[s.id]; return n; });
    await reloadSpecies(s.id).catch(() => {});
    setOpen((o) => ({ ...o, [s.id]: true }));
    if (done) toast(`${done} photo${done > 1 ? "s" : ""} added to ${s.common}${done ? ` (about ${kb(bytes / done)} each)` : ""}`);
    if (errors.length) toast(errors[0], "error");
  };

  const move = (sid: string, idx: number, dir: -1 | 1) => act(async () => {
    const list = [...(bySp[sid] || [])];
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    // a cover always stays first in the app, so only the order of the others is stored
    for (const [k, p] of list.entries()) if (canEdit(p) && p.sort !== k) await api.admin.updateMedia(p.id, { sort: k });
    await reloadSpecies(sid);
  });

  return (
    <>
      <PageHeader title="Photos" description="Reference photos by the pack’s reviewers. They are the main images on the species pages and list thumbnails in the app; iNaturalist photos only fill in where fewer than three reviewer photos exist." />

      <Card className="border-0 shadow-sm">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
          <div className="grid gap-1.5"><Label htmlFor="ph-pack">Pack</Label><RegionSelect id="ph-pack" value={region} onChange={setRegion} /></div>
          <div className="grid gap-1.5"><Label htmlFor="ph-credit">Credit on your uploads</Label>
            <Input id="ph-credit" value={defs.credit} maxLength={120} onChange={(e) => saveDefs({ ...defs, credit: e.target.value })} placeholder="Your name as photographer" /></div>
          <div className="grid gap-1.5"><Label htmlFor="ph-lic">Licence</Label>
            <NativeSelect id="ph-lic" value={defs.license} onChange={(e) => saveDefs({ ...defs, license: e.target.value })}>{PHOTO_LICENCES.map((l) => <option key={l}>{l}</option>)}</NativeSelect></div>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Shown in the app as “Photo: {defs.credit.trim() || "…"} · HerpWatch reviewer · {defs.license}”. Remembered on this computer. Photos are resized to 1600 px (about 300 KB) and their location data is removed before upload.
            <label className="ml-2 inline-flex items-center gap-1.5 whitespace-nowrap text-foreground"><input type="checkbox" checked={defs.packOnly} onChange={(e) => saveDefs({ ...defs, packOnly: e.target.checked })} /> Only for this pack</label>
          </p>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span><b className="tabular-nums">{withPhoto}</b> of <span className="tabular-nums">{rows.length}</span> species in {regionName(region)} have a reviewer photo</span>
          <span className="text-muted-foreground"><span className="tabular-nums">{total}</span> photos · <span className="tabular-nums">{mine}</span> yours</span>
        </div>
        <Progress value={rows.length ? (withPhoto / rows.length) * 100 : 0} className="h-1.5" aria-label="Species with a reviewer photo" />
        <div className="flex flex-wrap items-center gap-2">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
            {([["all", `All ${rows.length}`], ["none", `No photo yet ${rows.length - withPhoto}`], ["has", `With photos ${withPhoto}`], ["mine", "My photos"]] as [Filter, string][]).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={cn("shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm transition-colors", filter === k ? "bg-foreground text-background" : "bg-muted hover:bg-accent")}>{l}</button>
            ))}
          </div>
          <SearchInput value={q} onChange={setQ} placeholder="Find a species" className="ml-auto w-full sm:w-64" />
        </div>
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {entries === null ? <p className="p-6 text-sm text-muted-foreground">Loading…</p>
            : !rows.length ? <EmptyState icon={Images} title="No species in this pack">Choose a region that has a checklist.</EmptyState>
            : !shown.length ? <EmptyState icon={Images} title="Nothing here">{filter === "none" ? "Every species in this pack has a reviewer photo." : "No species match."}</EmptyState>
            : <ul>{shown.map(({ e, s, photos }) => (
              <SpeciesRow key={s.id} s={s} endemic={e.status === "endemic" || s.endemic} photos={photos} open={!!open[s.id]} busy={busy[s.id]} meId={me.id}
                onToggle={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}
                onFiles={(f) => upload(s, f)}
                canEdit={canEdit}
                onCover={(p) => act(async () => { await api.admin.setCover(p.id, !p.is_cover); await reloadSpecies(s.id); }, p.is_cover ? "Cover removed" : "Cover set: used as the thumbnail in the app")}
                onMove={(i, d) => move(s.id, i, d)}
                onEdit={setEditing}
                onDelete={(p) => { if (confirm("Delete this photo? It is removed from the app too.")) act(async () => { await api.admin.deleteMedia(p.id); await reloadSpecies(s.id); }, "Photo deleted"); }}
              />))}</ul>}
        </CardContent>
      </Card>

      {editing && <EditPhoto p={editing} onClose={() => setEditing(null)} onSave={(patch) => act(async () => { await api.admin.updateMedia(editing.id, patch); await reloadSpecies(editing.species_id); setEditing(null); }, "Saved")} />}
    </>
  );
}

function SpeciesRow({ s, endemic, photos, open, busy, meId, onToggle, onFiles, canEdit, onCover, onMove, onEdit, onDelete }: {
  s: Species; endemic: boolean; photos: Photo[]; open: boolean; busy?: string; meId: string; onToggle: () => void; onFiles: (f: File[]) => void; canEdit: (p: Photo) => boolean;
  onCover: (p: Photo) => void; onMove: (i: number, d: -1 | 1) => void; onEdit: (p: Photo) => void; onDelete: (p: Photo) => void;
}) {
  const [over, setOver] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const cover = photos[0];
  return (
    <li
      className={cn("relative border-b border-border/60 last:border-0 transition-colors", over && "bg-[#2b5d8c]/[0.06]")}
      onDragEnter={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) onFiles([...e.dataTransfer.files]); }}
    >
      {over && <div className="pointer-events-none absolute inset-1 z-10 grid place-items-center rounded-lg border-2 border-dashed text-sm font-medium" style={{ borderColor: BLUE, color: BLUE }}>Drop to add to {s.common}</div>}
      <div className="flex items-center gap-3 px-4 py-2.5">
        <button type="button" onClick={onToggle} disabled={!photos.length} className="size-14 shrink-0 overflow-hidden rounded-lg bg-muted" aria-label={photos.length ? `Show photos of ${s.common}` : undefined}>
          {cover ? <img src={safeUrl(cover.url)} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-muted-foreground"><ImagePlus className="size-5" /></span>}
        </button>
        <button type="button" onClick={onToggle} disabled={!photos.length} className="min-w-0 flex-1 text-left">
          <p className={cn("truncate text-sm font-medium", endemic && "text-[#a24b1f] dark:text-[#e3a07a]")}>{s.common}</p>
          <p className="truncate text-xs italic text-muted-foreground">{s.sci}</p>
        </button>
        <span className="hidden text-xs text-muted-foreground sm:inline">{busy || (photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""}` : "No photo yet")}</span>
        {photos.some((p) => p.added_by === meId) && <Badge variant="secondary" className="hidden md:inline-flex">Yours</Badge>}
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => input.current?.click()}><ImagePlus /> {busy ? "Working…" : "Add photos"}</Button>
        {photos.length > 0 && <Button size="icon" variant="ghost" className="size-8" onClick={onToggle} aria-expanded={open} aria-label="Show photos"><ChevronDown className={cn("transition-transform", open && "rotate-180")} /></Button>}
      </div>
      {busy && <p className="px-4 pb-2 text-xs sm:hidden" style={{ color: BLUE }}>{busy}</p>}
      {open && photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 px-4 pb-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {photos.map((p, i) => {
            const ed = canEdit(p);
            return (
              <figure key={p.id} className="group overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-black/5">
                <div className="relative">
                  <a href={safeUrl(p.url)} target="_blank" rel="noreferrer"><img src={safeUrl(p.url)} alt={s.common} loading="lazy" className="aspect-[4/3] w-full object-cover" /></a>
                  {p.is_cover && <span className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: BLUE }}>Cover</span>}
                  {p.pack_code && <span className="absolute right-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px]">This pack only</span>}
                </div>
                <figcaption className="px-2.5 pb-2 pt-1.5">
                  <p className="truncate text-xs">{p.credit ? `Photo: ${p.credit}` : <span className="text-muted-foreground">No credit</span>}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{[p.license || "No licence", p.added_by === meId ? "yours" : "another reviewer"].join(" · ")}</p>
                  {ed && (
                    <div className="mt-1 flex items-center gap-0.5">
                      <Button size="icon" variant="ghost" className={cn("size-7", p.is_cover && "text-[#2b5d8c]")} title={p.is_cover ? "Remove as cover" : "Make this the cover"} aria-label={p.is_cover ? "Remove as cover" : "Make this the cover"} onClick={() => onCover(p)}><Star className={cn("size-4", p.is_cover && "fill-current")} /></Button>
                      <Button size="icon" variant="ghost" className="size-7" title="Move earlier" aria-label="Move earlier" disabled={i === 0 || !!p.is_cover || !!photos[i - 1].is_cover || !canEdit(photos[i - 1])} onClick={() => onMove(i, -1)}><ChevronLeft className="size-4" /></Button>
                      <Button size="icon" variant="ghost" className="size-7" title="Move later" aria-label="Move later" disabled={i === photos.length - 1 || !!p.is_cover || !canEdit(photos[i + 1])} onClick={() => onMove(i, 1)}><ChevronRight className="size-4" /></Button>
                      <Button size="icon" variant="ghost" className="size-7" title="Edit credit, licence, caption" aria-label="Edit" onClick={() => onEdit(p)}><Pencil className="size-4" /></Button>
                      <Button size="icon" variant="ghost" className="ml-auto size-7 hover:text-destructive" title="Delete" aria-label="Delete" onClick={() => onDelete(p)}><Trash2 className="size-4" /></Button>
                    </div>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </li>
  );
}

function EditPhoto({ p, onClose, onSave }: { p: Photo; onClose: () => void; onSave: (patch: Partial<Photo>) => void }) {
  const [f, setF] = React.useState({ credit: p.credit, license: p.license, caption: p.caption });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Edit photo</DialogTitle><DialogDescription>Credit and licence are shown under the photo in the app.</DialogDescription></DialogHeader>
        <img src={safeUrl(p.url)} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label htmlFor="pe-credit">Credit</Label><Input id="pe-credit" value={f.credit} maxLength={120} onChange={(e) => setF({ ...f, credit: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label htmlFor="pe-lic">Licence</Label><NativeSelect id="pe-lic" value={f.license} onChange={(e) => setF({ ...f, license: e.target.value })}>{[...new Set([f.license, ...PHOTO_LICENCES])].map((l) => <option key={l} value={l}>{l || "Choose…"}</option>)}</NativeSelect></div>
          <div className="grid gap-1.5"><Label htmlFor="pe-cap">Caption / locality</Label><Input id="pe-cap" value={f.caption} maxLength={300} onChange={(e) => setF({ ...f, caption: e.target.value })} placeholder="Adult male, Mount Harriet" /></div>
        </div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onSave({ credit: f.credit.trim(), license: f.license, caption: f.caption.trim() })}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
