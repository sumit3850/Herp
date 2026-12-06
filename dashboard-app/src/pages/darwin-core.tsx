import * as React from "react";
import { Archive, Download, FileText, Loader2, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageHeader, RegionSelect } from "@/components/common";
import { useData } from "@/lib/store";
import { num } from "@/lib/format";
import { columnsOf, datasetLicense, emlXml, licenseName, metaXml, toTsv } from "@/lib/dwc";
import { makeZip } from "@/lib/zip";
import type { DwcRow } from "@/lib/hw";

/* fallback headers when a file has no rows (same order as the database functions) */
const OCC_COLS = ["occurrenceID", "eventID", "basisOfRecord", "eventDate", "year", "month", "day", "scientificName", "scientificNameAuthorship", "taxonRank", "kingdom", "phylum", "class", "order", "family", "genus", "vernacularName", "individualCount", "occurrenceStatus", "vitality", "decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters", "geodeticDatum", "countryCode", "country", "stateProvince", "county", "island", "locality", "minimumElevationInMeters", "maximumElevationInMeters", "habitat", "recordedBy", "identifiedBy", "previousIdentifications", "identificationVerificationStatus", "samplingProtocol", "samplingEffort", "sex", "lifeStage", "behavior", "occurrenceRemarks", "associatedMedia", "license", "rightsHolder", "dataGeneralizations", "informationWithheld", "institutionCode", "collectionCode", "modified"];
const EV_COLS = ["eventID", "eventDate", "year", "month", "day", "samplingProtocol", "sampleSizeValue", "sampleSizeUnit", "samplingEffort", "decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters", "geodeticDatum", "countryCode", "country", "stateProvince", "county", "island", "locality", "eventRemarks", "dataGeneralizations", "modified"];

type Result = { occ: DwcRow[]; ev: DwcRow[]; at: Date; key: string };

export function DarwinCorePage() {
  const { hw, regionName } = useData();
  const [pack, setPack] = React.useState(hw.C.DEFAULT_REGION || "IN-AN");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [kind, setKind] = React.useState<"occurrence" | "event">("occurrence");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [res, setRes] = React.useState<Result | null>(null);
  const key = `${pack}|${from}|${to}|${pending}`;

  const run = async () => {
    setBusy(true); setErr("");
    try {
      const [occ, ev] = await Promise.all([
        hw.api.admin.dwcOccurrences({ pack, includePending: pending, from: from || null, to: to || null }),
        hw.api.admin.dwcEvents({ pack, from: from || null, to: to || null }),
      ]);
      setRes({ occ, ev, at: new Date(), key });
    } catch (e) {
      const m = (e as Error).message || String(e);
      setErr(/dwc_|function|schema cache/i.test(m) ? `${m}. Re-run supabase/setup.sql (database v12) in Supabase.` : m);
      setRes(null);
    }
    setBusy(false);
  };

  // in a sampling-event dataset every occurrence must belong to an event in event.txt
  const files = React.useMemo(() => {
    if (!res) return null;
    const evIds = new Set(res.ev.map((e) => String(e.eventID)));
    const occ = kind === "event" ? res.occ.filter((r) => r.eventID && evIds.has(String(r.eventID))) : res.occ;
    const occCols = columnsOf(res.occ, OCC_COLS);
    const evCols = columnsOf(res.ev, EV_COLS);
    const region = regionName(pack);
    const title = `HerpWatch: ${kind === "event" ? "herpetofauna survey checklists" : "reptile and amphibian observations"} from ${region}`;
    const out: Record<string, string> = {
      "occurrence.txt": toTsv(occ, occCols),
      "event.txt": toTsv(res.ev, evCols),
      "meta.xml": metaXml(kind, occCols, evCols),
      "eml.xml": emlXml({ title, region, occ, generated: res.at, pending, kind }),
    };
    if (kind === "occurrence") {
      // event.txt is not part of an occurrence-core archive; it stays a separate download
      const { "event.txt": _ev, ...zipFiles } = out; void _ev;
      return { out, zipFiles, occ };
    }
    return { out, zipFiles: out, occ };
  }, [res, kind, pack, pending, regionName]);

  const stamp = (res?.at || new Date()).toISOString().slice(0, 10);
  const dl = (name: string) => files && hw.util.download(name, files.out[name], name.endsWith(".xml") ? "application/xml" : "text/tab-separated-values");
  const dlZip = () => files && hw.util.download(`herpwatch-dwca-${pack}-${stamp}.zip`, makeZip(files.zipFiles, res?.at), "application/zip");

  const occ = files?.occ || [];
  const generalised = occ.filter((r) => r.dataGeneralizations).length;
  const licences = occ.reduce<Record<string, number>>((a, r) => { const l = String(r.license || ""); a[l] = (a[l] || 0) + 1; return a; }, {});
  const species = new Set(occ.map((r) => r.scientificName)).size;
  const stale = res && res.key !== key;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Darwin Core export" description="Prepare a Darwin Core Archive for GBIF (upload it to an IPT, or send it to a GBIF node). Private records are never included; restricted records and sensitive species are generalised; recorders are named by username only." />

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="grid gap-1.5 lg:col-span-2"><Label htmlFor="dwc-pack">Pack (region)</Label><RegionSelect id="dwc-pack" value={pack} onChange={setPack} /></div>
          <div className="grid gap-1.5"><Label htmlFor="dwc-from">Observed from</Label><Input id="dwc-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="dwc-to">to</Label><Input id="dwc-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="dwc-st">Records</Label>
            <NativeSelect id="dwc-st" value={pending ? "pending" : "verified"} onChange={(e) => setPending(e.target.value === "pending")}>
              <option value="verified">Verified only</option><option value="pending">Verified + pending</option>
            </NativeSelect></div>
          <div className="grid gap-1.5 lg:col-span-2"><Label htmlFor="dwc-kind">Dataset type</Label>
            <NativeSelect id="dwc-kind" value={kind} onChange={(e) => setKind(e.target.value as "occurrence" | "event")}>
              <option value="occurrence">Occurrence dataset (every record)</option>
              <option value="event">Sampling-event dataset (complete checklists only)</option>
            </NativeSelect></div>
          <div className="flex items-end lg:col-span-3">
            <Button onClick={run} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Archive />} {busy ? "Preparing…" : res ? "Prepare again" : "Prepare export"}</Button>
            {stale && <span className="ml-3 text-sm text-muted-foreground">Filters changed: prepare again.</span>}
          </div>
        </CardContent>
      </Card>

      {err && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{err}</p>}

      {!res && !err && <Card><EmptyState icon={FileText} title="Nothing prepared yet">Choose the pack and dates, then Prepare export.</EmptyState></Card>}

      {res && files && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-base">Archive</CardTitle>
              <CardDescription>{kind === "occurrence" ? "occurrence.txt is the core. event.txt (checklists) is offered separately for a sampling-event dataset." : "event.txt is the core and occurrence.txt is linked to it by eventID. Single observations are left out."}</CardDescription></CardHeader>
            <CardContent className="grid gap-3">
              <Button onClick={dlZip} className="justify-self-start"><Archive /> Download Darwin Core Archive (.zip)</Button>
              <div className="flex flex-wrap gap-2">
                {Object.keys(files.out).map((n) => <Button key={n} size="sm" variant="outline" onClick={() => dl(n)}><Download /> {n}</Button>)}
              </div>
              <p className="text-xs text-muted-foreground">eml.xml is a template: replace each TODO (creator, contact, organisation, citation) here or in the IPT before publishing.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4" /> Contents</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Occurrences</dt><dd className="text-right tabular-nums">{num(occ.length)}</dd>
                <dt className="text-muted-foreground">Checklists (events)</dt><dd className="text-right tabular-nums">{num(res.ev.length)}</dd>
                <dt className="text-muted-foreground">Species</dt><dd className="text-right tabular-nums">{num(species)}</dd>
                <dt className="text-muted-foreground">Generalised locations</dt><dd className="text-right tabular-nums">{num(generalised)}</dd>
                <dt className="text-muted-foreground">Dataset licence</dt><dd className="text-right">{licenseName(datasetLicense(occ)).replace(/^Creative Commons /, "")}</dd>
              </dl>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(licences).map(([l, n]) => <Badge key={l} variant="secondary">{licenseName(l).replace(/^Creative Commons |Public Domain /, "")}: {num(n)}</Badge>)}
              </div>
            </CardContent>
          </Card>
          <Card className="lg:col-span-3">
            <CardHeader><CardTitle className="text-base">Preview (first 8 occurrences)</CardTitle></CardHeader>
            {occ.length === 0 ? <EmptyState icon={FileText} title="No records match">Verified, public or restricted records with a date are exported. Try another pack, wider dates, or include pending records.</EmptyState> : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow>{["eventDate", "scientificName", "individualCount", "decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters", "island", "recordedBy", "identificationVerificationStatus", "license"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
                  <TableBody>
                    {occ.slice(0, 8).map((r) => (
                      <TableRow key={String(r.occurrenceID)}>
                        <TableCell className="whitespace-nowrap">{String(r.eventDate ?? "")}</TableCell>
                        <TableCell className="italic">{String(r.scientificName ?? "")}</TableCell>
                        <TableCell className="text-right tabular-nums">{String(r.individualCount ?? "")}</TableCell>
                        <TableCell className="tabular-nums">{String(r.decimalLatitude ?? "")}</TableCell>
                        <TableCell className="tabular-nums">{String(r.decimalLongitude ?? "")}</TableCell>
                        <TableCell className="text-right tabular-nums">{String(r.coordinateUncertaintyInMeters ?? "")}</TableCell>
                        <TableCell>{String(r.island ?? r.county ?? "")}</TableCell>
                        <TableCell>{String(r.recordedBy ?? "")}</TableCell>
                        <TableCell>{String(r.identificationVerificationStatus ?? "")}</TableCell>
                        <TableCell className="max-w-40 truncate text-xs">{licenseName(String(r.license ?? "")).replace(/^Creative Commons /, "")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
