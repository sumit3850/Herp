/*
 * Darwin Core Archive helpers: TSV files, meta.xml and an eml.xml template for GBIF / an IPT.
 * The rows come from the dwc_occurrences / dwc_events RPCs (database v12), whose column names
 * are already Darwin Core terms.
 */
import type { DwcRow } from "@/lib/hw";

const DCTERMS = new Set(["license", "modified", "rightsHolder", "references", "bibliographicCitation", "accessRights", "language", "type"]);
export const termUri = (t: string) => (DCTERMS.has(t) ? `http://purl.org/dc/terms/${t}` : `http://rs.tdwg.org/dwc/terms/${t}`);

const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/[\t\r\n]+/g, " ").trim());
/** Columns in the canonical order (JSON key order is not guaranteed), plus any new ones at the end. */
export function columnsOf(rows: DwcRow[], order: string[] = []): string[] {
  if (!rows.length) return order;
  const keys = Object.keys(rows[0]);
  return [...order.filter((c) => keys.includes(c)), ...keys.filter((k) => !order.includes(k))];
}
export function toTsv(rows: DwcRow[], cols: string[]): string {
  return [cols.join("\t"), ...rows.map((r) => cols.map((c) => cell(r[c])).join("\t"))].join("\n") + "\n";
}

const xml = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function fileBlock(tag: "core" | "extension", rowType: string, file: string, cols: string[], idCol: string) {
  const idIdx = cols.indexOf(idCol);
  const idTag = tag === "core" ? "id" : "coreid";
  return `  <${tag} encoding="UTF-8" fieldsTerminatedBy="\\t" linesTerminatedBy="\\n" fieldsEnclosedBy="" ignoreHeaderLines="1" rowType="${rowType}">
    <files><location>${file}</location></files>
    <${idTag} index="${idIdx}" />
${cols.map((c, i) => `    <field index="${i}" term="${termUri(c)}"/>`).join("\n")}
  </${tag}>`;
}

/**
 * kind "occurrence": occurrence.txt is the core (every exported record).
 * kind "event": event.txt is the core and occurrence.txt an extension linked by eventID
 * (a sampling-event dataset: only records from complete checklists).
 */
export function metaXml(kind: "occurrence" | "event", occCols: string[], evCols: string[]): string {
  const OCC = "http://rs.tdwg.org/dwc/terms/Occurrence";
  const EV = "http://rs.tdwg.org/dwc/terms/Event";
  const blocks = kind === "occurrence"
    ? [fileBlock("core", OCC, "occurrence.txt", occCols, "occurrenceID")]
    : [fileBlock("core", EV, "event.txt", evCols, "eventID"), fileBlock("extension", OCC, "occurrence.txt", occCols, "eventID")];
  return `<?xml version="1.0" encoding="UTF-8"?>
<archive xmlns="http://rs.tdwg.org/dwc/text/" metadata="eml.xml">
${blocks.join("\n")}
</archive>
`;
}

const LICENSE_RANK: Record<string, number> = {
  "http://creativecommons.org/publicdomain/zero/1.0/legalcode": 0,
  "http://creativecommons.org/licenses/by/4.0/legalcode": 1,
  "http://creativecommons.org/licenses/by-nc/4.0/legalcode": 2,
};
const LICENSE_NAME: Record<string, string> = {
  "http://creativecommons.org/publicdomain/zero/1.0/legalcode": "Public Domain (CC0 1.0)",
  "http://creativecommons.org/licenses/by/4.0/legalcode": "Creative Commons Attribution (CC-BY) 4.0",
  "http://creativecommons.org/licenses/by-nc/4.0/legalcode": "Creative Commons Attribution Non Commercial (CC-BY-NC) 4.0",
};
/** GBIF: the dataset licence must be at least as restrictive as the most restrictive record. */
export function datasetLicense(rows: DwcRow[]): string {
  let best = "http://creativecommons.org/publicdomain/zero/1.0/legalcode";
  for (const r of rows) {
    const l = String(r.license || "");
    if ((LICENSE_RANK[l] ?? -1) > (LICENSE_RANK[best] ?? -1)) best = l;
  }
  return rows.length ? best : "http://creativecommons.org/licenses/by/4.0/legalcode";
}
export const licenseName = (uri: string) => LICENSE_NAME[uri] || uri;

export interface EmlInput { title: string; region: string; occ: DwcRow[]; generated: Date; pending: boolean; kind: "occurrence" | "event" }
export function emlXml(o: EmlInput): string {
  const lats = o.occ.map((r) => Number(r.decimalLatitude)).filter((x) => Number.isFinite(x) && x !== 0);
  const lngs = o.occ.map((r) => Number(r.decimalLongitude)).filter((x) => Number.isFinite(x) && x !== 0);
  const years = o.occ.map((r) => Number(r.year)).filter((x) => Number.isFinite(x) && x > 0);
  const classes = [...new Set(o.occ.map((r) => String(r.class || "")).filter(Boolean))].sort();
  const lic = datasetLicense(o.occ);
  const ymin = years.length ? Math.min(...years) : o.generated.getFullYear();
  const ymax = years.length ? Math.max(...years) : o.generated.getFullYear();
  const bbox = lats.length
    ? { w: Math.min(...lngs), e: Math.max(...lngs), n: Math.max(...lats), s: Math.min(...lats) }
    : { w: 92.2, e: 93.95, n: 13.7, s: 6.7 };
  const today = o.generated.toISOString().slice(0, 10);
  const contact = `      <individualName><givenName>TODO</givenName><surName>TODO</surName></individualName>
      <organizationName>TODO: organisation</organizationName>
      <positionName>TODO: role</positionName>
      <electronicMailAddress>TODO@example.org</electronicMailAddress>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Template generated by the HerpWatch dashboard. Replace every TODO before publishing (or edit the metadata in your IPT). -->
<eml:eml xmlns:eml="https://eml.ecoinformatics.org/eml-2.2.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="https://eml.ecoinformatics.org/eml-2.2.0 https://rs.gbif.org/schema/eml-gbif-profile/1.3/eml.xsd"
  packageId="TODO-dataset-uuid" system="http://gbif.org" scope="system" xml:lang="en">
  <dataset>
    <title xml:lang="en">${xml(o.title)}</title>
    <creator>
${contact}
    </creator>
    <metadataProvider>
${contact}
    </metadataProvider>
    <pubDate>${today}</pubDate>
    <language>en</language>
    <abstract>
      <para>${xml(`${o.kind === "event" ? "Complete-list survey checklists" : "Observations"} of reptiles and amphibians (herpetofauna) in ${o.region}, recorded by volunteers and researchers with the HerpWatch app. ${o.pending ? "Verified records and records still pending review." : "Only records verified by HerpWatch reviewers."} Records marked private by their observers are not included. Coordinates of restricted records and of sensitive species (IUCN CR, EN, VU or at risk from trade) are generalised to 0.1 degree; see dataGeneralizations.`)}</para>
      <para>${xml(`${o.occ.length} occurrence records, ${ymin === ymax ? ymin : `${ymin}–${ymax}`}.`)}</para>
    </abstract>
    <keywordSet>
      <keyword>Occurrence</keyword>${o.kind === "event" ? "\n      <keyword>Samplingevent</keyword>" : ""}
      <keywordThesaurus>GBIF Dataset Type Vocabulary: http://rs.gbif.org/vocabulary/gbif/dataset_type_2015-07-10.xml</keywordThesaurus>
    </keywordSet>
    <keywordSet>
      <keyword>Reptilia</keyword>
      <keyword>Amphibia</keyword>
      <keyword>Citizen science</keyword>
      <keywordThesaurus>N/A</keywordThesaurus>
    </keywordSet>
    <intellectualRights>
      <para>This work is licensed under a <ulink url="${xml(lic)}"><citetitle>${xml(licenseName(lic))}</citetitle></ulink>. Each record carries its recorder's own licence in the license column.</para>
    </intellectualRights>
    <coverage>
      <geographicCoverage>
        <geographicDescription>${xml(o.region)}</geographicDescription>
        <boundingCoordinates>
          <westBoundingCoordinate>${bbox.w.toFixed(3)}</westBoundingCoordinate>
          <eastBoundingCoordinate>${bbox.e.toFixed(3)}</eastBoundingCoordinate>
          <northBoundingCoordinate>${bbox.n.toFixed(3)}</northBoundingCoordinate>
          <southBoundingCoordinate>${bbox.s.toFixed(3)}</southBoundingCoordinate>
        </boundingCoordinates>
      </geographicCoverage>
      <temporalCoverage>
        <rangeOfDates>
          <beginDate><calendarDate>${ymin}-01-01</calendarDate></beginDate>
          <endDate><calendarDate>${ymax}-12-31</calendarDate></endDate>
        </rangeOfDates>
      </temporalCoverage>
      <taxonomicCoverage>
        <generalTaxonomicCoverage>Reptiles and amphibians</generalTaxonomicCoverage>
${(classes.length ? classes : ["Reptilia", "Amphibia"]).map((c) => `        <taxonomicClassification><taxonRankName>class</taxonRankName><taxonRankValue>${xml(c)}</taxonRankValue></taxonomicClassification>`).join("\n")}
      </taxonomicCoverage>
    </coverage>
    <maintenance>
      <description><para>TODO: how often the dataset is re-exported (for example monthly).</para></description>
      <maintenanceUpdateFrequency>monthly</maintenanceUpdateFrequency>
    </maintenance>
    <contact>
${contact}
    </contact>
    <methods>
      <methodStep><description><para>Observations are recorded in the HerpWatch app with GPS position, date and optional photos, either as single observations or on checklists (with protocol, duration, distance and whether the list is complete). Each record is reviewed by HerpWatch reviewers; records of sensitive and threatened species need two reviewers to agree.</para></description></methodStep>
      <qualityControl><description><para>Automatic checks flag records that are off the regional checklist, outside the usual months, unusually high counts, far from the region, or have impossible dates. Taxonomy follows the HerpWatch checklist; previousIdentifications keeps the name each record was entered as.</para></description></qualityControl>
      <sampling>
        <studyExtent><description><para>${xml(o.region)}</para></description></studyExtent>
        <samplingDescription><para>TODO: describe the survey design (opportunistic observations, transects, road-kill surveys...).</para></samplingDescription>
      </sampling>
    </methods>
    <project>
      <title>TODO: project title</title>
      <personnel>
        <individualName><surName>TODO</surName></individualName>
        <role>principalInvestigator</role>
      </personnel>
    </project>
  </dataset>
  <additionalMetadata>
    <metadata>
      <gbif>
        <dateStamp>${o.generated.toISOString()}</dateStamp>
        <hierarchyLevel>dataset</hierarchyLevel>
        <citation>TODO: Organisation (${o.generated.getFullYear()}). ${xml(o.title)}. Occurrence dataset.</citation>
      </gbif>
    </metadata>
  </additionalMetadata>
</eml:eml>
`;
}
