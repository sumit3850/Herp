import * as React from "react";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { BarChart3, Download, Info, Leaf, Route, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, MapView, StatCard } from "@/components/common";
import { useData, useToast } from "@/lib/store";
import { fmtDate, num } from "@/lib/format";
import type { PackInfo, RoadkillReport } from "@/lib/hw";

const chartConfig = {
  kills_on_surveys: { label: "Kills on surveys", color: "var(--chart-2)" },
  incidental: { label: "Incidental", color: "var(--chart-3)" },
  per_100km: { label: "Kills / 100 km", color: "var(--chart-4)" },
} satisfies ChartConfig;

const iso = (d: Date) => d.toISOString().slice(0, 10);
function periodRange(p: string): [string, string] {
  const now = new Date(), y = now.getFullYear();
  if (p === "12m") { const f = new Date(now); f.setFullYear(y - 1); f.setDate(f.getDate() + 1); return [iso(f), iso(now)]; }
  if (p === "year") return [`${y}-01-01`, iso(now)];
  if (p === "lastyear") return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  return ["", ""];
}
const rate = (v: number | null | undefined) => (v == null ? "—" : Number(v).toFixed(1));
const monthLabel = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

export function RoadkillReportView() {
  const { hw, regionName } = useData();
  const toast = useToast();
  const [packs, setPacks] = React.useState<PackInfo[]>([]);
  const [pack, setPack] = React.useState<string>(hw.C.DEFAULT_REGION || "IN-AN");
  const [period, setPeriod] = React.useState("all");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [rep, setRep] = React.useState<RoadkillReport | null>(null);
  const [error, setError] = React.useState("");
  const [allSpecies, setAllSpecies] = React.useState(false);

  React.useEffect(() => { hw.api.listPacks().then(setPacks).catch(() => setPacks([])); }, [hw]);
  React.useEffect(() => { if (period !== "custom") { const [f, t] = periodRange(period); setFrom(f); setTo(t); } }, [period]);
  React.useEffect(() => {
    let off = false;
    setRep(null); setError("");
    hw.api.roadkillReport(pack || null, from || null, to || null)
      .then((r) => { if (!off) setRep(r); })
      .catch((e: Error & { code?: string }) => { if (!off) setError(e.code === "db_update_needed" ? "The road-kill report needs the latest database: run supabase/setup.sql in the Supabase SQL Editor (safe to re-run), then reload." : e.message); });
    return () => { off = true; };
  }, [hw, pack, from, to]);

  const packName = pack ? packs.find((p) => p.code === pack)?.name || regionName(pack) : "All regions";
  const t = rep?.totals;
  const months = (rep?.by_month || []).map((m) => ({ month: monthLabel(m.month), kills_on_surveys: Number(m.kills_on_surveys), incidental: Number(m.kills) - Number(m.kills_on_surveys), per_100km: m.per_100km == null ? null : Number(m.per_100km), km: Number(m.km) }));
  const maxGroup = Math.max(1, ...(rep?.by_group || []).map((g) => Number(g.kills)));

  const fileBase = `roadkill-${(pack || "all").toLowerCase()}${from ? `-${from}` : ""}${to ? `_${to}` : ""}`;
  const sheets = () => {
    if (!rep || !t) return {};
    return {
      Summary: [{ pack: packName, from: from || "", to: to || "", surveys: t.surveys, logger_surveys: t.logger_surveys, checklist_surveys: t.checklist_surveys, km_surveyed: Number(t.km),
        kills: t.kills, kills_on_surveys: t.kills_on_surveys, incidental_kills: t.incidental_kills, kills_per_100km: t.per_100km ?? "", species: t.species, observers: t.observers }],
      Groups: rep.by_group.map((g) => ({ group: g.grp, kills: g.kills, kills_on_surveys: g.kills_on_surveys, records: g.records, species: g.species, kills_per_100km: g.per_100km ?? "" })),
      Species: rep.by_species.map((s) => ({ species: s.name, scientific_name: s.sci || "", group: s.grp, kills: s.kills, kills_on_surveys: s.kills_on_surveys, records: s.records, kills_per_100km: s.per_100km ?? "" })),
      Months: rep.by_month.map((m) => ({ month: m.month, surveys: m.surveys, km: Number(m.km), kills: m.kills, kills_on_surveys: m.kills_on_surveys, kills_per_100km: m.per_100km ?? "" })),
      Roads: rep.by_road.map((r) => ({ road: r.road, surveys: r.surveys, km: Number(r.km), kills: r.kills, kills_per_100km: r.per_100km ?? "" })),
      Hotspots: rep.hotspots.map((h) => ({ cell_lat: h.lat, cell_lng: h.lng, kills: h.kills, records: h.records, species: h.species, top_species: (h.top || []).join("; "), first: h.first_at, last: h.last_at })),
    } as Record<string, Record<string, unknown>[]>;
  };
  // one tidy CSV: a "table" column says which breakdown each row belongs to
  const csv = () => {
    const rows = Object.entries(sheets()).flatMap(([table, rs]) => rs.map((r) => ({ table: table.toLowerCase(), ...r })));
    hw.util.download(`${fileBase}.csv`, hw.util.toCSV(rows));
  };
  const xlsx = () => hw.util.downloadXlsx(`${fileBase}.xlsx`, sheets()).catch((e: Error) => toast(e.message, "error"));

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="grid gap-1.5"><Label htmlFor="rk-pack">Pack</Label>
            <NativeSelect id="rk-pack" value={pack} onChange={(e) => setPack(e.target.value)} className="w-60">
              <option value="">All regions</option>
              {packs.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
              {pack && !packs.some((p) => p.code === pack) && <option value={pack}>{regionName(pack)}</option>}
            </NativeSelect></div>
          <div className="grid gap-1.5"><Label htmlFor="rk-period">Period</Label>
            <NativeSelect id="rk-period" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-44">
              <option value="all">All time</option><option value="12m">Last 12 months</option><option value="year">This year</option><option value="lastyear">Last year</option><option value="custom">Custom dates</option>
            </NativeSelect></div>
          {period === "custom" && <>
            <div className="grid gap-1.5"><Label htmlFor="rk-from">From</Label><Input id="rk-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="w-40" /></div>
            <div className="grid gap-1.5"><Label htmlFor="rk-to">To</Label><Input id="rk-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="w-40" /></div>
          </>}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={csv} disabled={!rep}><Download /> CSV</Button>
            <Button variant="outline" onClick={xlsx} disabled={!rep}><Download /> Excel</Button>
          </div>
        </CardContent>
      </Card>

      {error ? <Card><EmptyState icon={Info} title="Report not available">{error}</EmptyState></Card> : !rep || !t ? (
        <div className="flex flex-col gap-4"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px]" />)}</div><Skeleton className="h-72" /></div>
      ) : (
        <>
          {rep.scope === "own" && <p className="text-sm text-muted-foreground">This report covers your own records only.</p>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Road surveyed" value={`${Number(t.km).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km`} hint={`${num(t.surveys)} surveys · ${num(t.observers)} observers`} icon={Route} />
            <StatCard label="Road-kills" value={num(t.kills)} hint={`${num(t.kills_on_surveys)} on surveys · ${num(t.incidental_kills)} incidental`} icon={X} />
            <StatCard label="Kills per 100 km" value={rate(t.per_100km)} hint={t.per_100km == null ? "no survey distance yet" : "kills on surveys ÷ km surveyed"} icon={BarChart3} />
            <StatCard label="Species killed" value={num(t.species)} hint={`${rep.by_group.length} groups`} icon={Leaf} />
          </div>

          {!t.kills && !t.surveys ? <Card><EmptyState icon={Route} title={`No road-kill data for ${packName}${from || to ? " in this period" : ""}`}>Road surveys and road-killed animals recorded in the field app appear here.</EmptyState></Card> : <>
            <Card>
              <CardHeader><CardTitle>By month</CardTitle><CardDescription>Road-kills per month (bars) and kills per 100 km surveyed that month (line)</CardDescription></CardHeader>
              <CardContent>
                <ChartContainer config={chartConfig} className="h-64 w-full">
                  <ComposedChart data={months} margin={{ left: 4, right: 4, top: 8 }} accessibilityLayer>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} minTickGap={12} />
                    <YAxis yAxisId="n" tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                    <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} width={36} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar yAxisId="n" dataKey="kills_on_surveys" stackId="k" fill="var(--color-kills_on_surveys)" radius={[0, 0, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                    <Bar yAxisId="n" dataKey="incidental" stackId="k" fill="var(--color-incidental)" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                    <Line yAxisId="r" dataKey="per_100km" type="linear" stroke="var(--color-per_100km)" strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
                  </ComposedChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">By group</CardTitle></CardHeader>
                <Table>
                  <TableHeader><TableRow><TableHead>Group</TableHead><TableHead className="w-[38%]" /><TableHead className="text-right">Kills</TableHead><TableHead className="text-right">/100 km</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {rep.by_group.map((g) => (
                      <TableRow key={g.grp}>
                        <TableCell className="font-medium">{g.grp}<span className="block text-xs font-normal text-muted-foreground">{num(g.species)} species</span></TableCell>
                        <TableCell><div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary/70" style={{ width: `${(Number(g.kills) / maxGroup) * 100}%` }} /></div></TableCell>
                        <TableCell className="text-right tabular-nums">{num(g.kills)}</TableCell>
                        <TableCell className="text-right tabular-nums">{rate(g.per_100km)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">By road stretch</CardTitle><CardDescription>Named by the survey’s road or checklist title</CardDescription></CardHeader>
                {!rep.by_road.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">No surveys in this period.</p> : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Road</TableHead><TableHead className="text-right">km</TableHead><TableHead className="text-right">Kills</TableHead><TableHead className="whitespace-nowrap text-right">/100 km</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {rep.by_road.slice(0, 12).map((r) => (
                        <TableRow key={r.road}><TableCell className="max-w-[16rem]"><span className="block truncate font-medium">{r.road}</span><span className="text-xs text-muted-foreground">{num(r.surveys)} surveys</span></TableCell>
                          <TableCell className="text-right tabular-nums">{Number(r.km).toFixed(1)}</TableCell><TableCell className="text-right tabular-nums">{num(r.kills)}</TableCell><TableCell className="text-right tabular-nums">{rate(r.per_100km)}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">By species</CardTitle><CardDescription>Kills per 100 km use only animals found on a survey; incidental finds count in the totals.</CardDescription></CardHeader>
              <Table>
                <TableHeader><TableRow><TableHead>Species</TableHead><TableHead>Group</TableHead><TableHead className="text-right">Kills</TableHead><TableHead className="text-right">On surveys</TableHead><TableHead className="text-right">/100 km</TableHead></TableRow></TableHeader>
                <TableBody>
                  {(allSpecies ? rep.by_species : rep.by_species.slice(0, 12)).map((s) => (
                    <TableRow key={`${s.species_id}-${s.name}`}>
                      <TableCell><span className="font-medium">{s.name}</span>{s.sci && <i className="block text-xs text-muted-foreground">{s.sci}</i>}</TableCell>
                      <TableCell className="text-sm">{s.grp}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(s.kills)}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(s.kills_on_surveys)}</TableCell>
                      <TableCell className="text-right tabular-nums">{rate(s.per_100km)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {rep.by_species.length > 12 && <div className="border-t px-4 py-2"><Button variant="link" size="sm" className="px-0" onClick={() => setAllSpecies(!allSpecies)}>{allSpecies ? "Show the top 12" : `Show all ${rep.by_species.length} species`}</Button></div>}
            </Card>

            {rep.hotspots.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Hotspots</CardTitle><CardDescription>Carcasses grouped into ~1 km cells (0.01°), most kills first</CardDescription></CardHeader>
                <CardContent className="pb-3">
                  <MapView height={300} points={rep.hotspots.map((h) => ({ lat: Number(h.lat), lng: Number(h.lng), color: "#b4441a", kind: "cross" as const, label: `${h.kills} kills · ${(h.top || []).join(", ")}` }))} />
                </CardContent>
                <Table>
                  <TableHeader><TableRow><TableHead>Cell centre</TableHead><TableHead className="text-right">Kills</TableHead><TableHead className="text-right">Species</TableHead><TableHead>Most often</TableHead><TableHead>Last</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {rep.hotspots.slice(0, 10).map((h) => (
                      <TableRow key={`${h.lat},${h.lng}`}>
                        <TableCell className="whitespace-nowrap font-mono text-xs">{Number(h.lat).toFixed(3)}, {Number(h.lng).toFixed(3)}</TableCell>
                        <TableCell className="text-right tabular-nums">{num(h.kills)}</TableCell>
                        <TableCell className="text-right tabular-nums">{num(h.species)}</TableCell>
                        <TableCell className="max-w-[18rem] truncate text-sm">{(h.top || []).join(", ")}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{fmtDate(h.last_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </>}

          <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-px size-3.5 shrink-0" />
            <span>Km surveyed = road-kill logger surveys + submitted checklists that are road surveys or contain a road-killed animal, in {packName} (and the districts and islands within it){from || to ? `, started ${from ? `from ${fmtDate(from)}` : ""}${from && to ? " " : ""}${to ? `to ${fmtDate(to)}` : ""}` : ""}. A survey’s distance is its recorded km, or the length of its GPS track. Rejected and duplicate records are left out; kills are individuals.</span></p>
        </>
      )}
    </div>
  );
}
