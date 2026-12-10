/**
 * View model for the mock property page. A null fixture value never becomes a row.
 * Locked sections omit the secret, so it is not rendered into HTML.
 */

import { daysToAuction } from "@/lib/days";
import { formatShekel, formatShekelPerSqm, formatSqm, safeHttpUrl } from "@/lib/format";
import { propertyStatusLabel, propertyTypeLabel } from "@/lib/labels";
import { multiPolygonCenter, type MapParcelGeometry } from "@/lib/map/parcel";
import { parcelLine } from "@/lib/property-detail";
import type { MockPropertyDetails } from "@/mocks/property-page/details";
import type { MockComp, MockProperty, ParcelFeature } from "@/mocks/property-page/types";
import type { PropertyStatus } from "@/lib/types";
import {
  auctionDateBlock,
  displayDocumentName,
  floorIsAmbiguous,
  formatCount,
  formatDotDate,
  formatPlotOffer,
  formatQuantity,
  genericTitle,
  normalizedTimestamp,
  plotOffersFromNotes,
  redactPersonal,
  sizeIsPlot,
  glueUnits,
  parcelNoteRemainder,
  rangeEndsFit,
  sameParcelNumbers,
  splitParcelTitle,
  streetName,
  violationLabel,
  yesNo,
} from "@/lib/mock-property/text";

export type MockTabId = "overview" | "legal" | "location" | "deals" | "auction" | "documents";

export type Secret<T> = { state: "hidden" } | { state: "open"; value: T };

export type Fact = { label: string; value: string };
export type Stat = { label: string; value: string; suffix: string | null };
export type PriceRow = { label: string; value: string };

/** Fields on the optional pre-purchase card. Anything unknown is null and stays off the card. */
export type BasicCard = {
  typeLabel: string;
  city: string | null;
  street: string | null;
  size: string | null;
  rooms: string | null;
  auction: string | null;
};

export type CompRow = {
  key: string;
  date: string;
  amount: string;
  area: string | null;
  rooms: string | null;
  ppsqm: string;
  nature: string | null;
  distance: string | null;
};

export type EstimateBlock =
  | { state: "hidden" }
  | { state: "open"; label: string; amount: string; note: string; disclaimer: string; gap: string | null };

export type DealsBody = {
  summary: string | null;
  medianAmount: string | null;
  avgAmount: string | null;
  ppsqm: {
    median: string;
    low: string | null;
    high: string | null;
    /** Compact ₪ figures for the captions on the bar. */
    medianMark: string | null;
    lowMark: string | null;
    highMark: string | null;
    /** "25,029–31,320 ₪ למ״ר" when the endpoint captions would collide. */
    rangeLine: string | null;
    endsFit: boolean;
    /** 0–1 on the track, from the scale minimum. */
    bandStart: number | null;
    bandEnd: number | null;
    marker: number | null;
  } | null;
  similar: { countLabel: string; ppsqm: string | null; amount: string | null } | null;
  estimate: EstimateBlock;
  sameParcel:
    | { state: "hidden" }
    | { state: "none" }
    | { state: "stats"; countLabel: string; lastDate: string | null; ppsqm: string | null; amount: string | null };
  similarListTitle: string | null;
  sameParcelListTitle: string | null;
  similarComps: CompRow[];
  sameParcelComps: CompRow[];
  notes: string[];
};

export type MapBlock = {
  lat: number;
  lng: number;
  address: string;
  markerLabel: string;
  parcel: MapParcelGeometry | null;
};

export type ReceiverField = { key: "office" | "name" | "phone" | "email"; label: string; value: string | null };

export type MockTab = { id: MockTabId; label: string; shortLabel: string };

export type MockPropertyView = {
  id: string;
  heading: string;
  documentTitle: string;
  badge: string;
  headingMain: string;
  headingNote: string | null;
  /** Basics for the overview card. Present whenever the property has any of them. */
  keyFacts: Fact[];
  basic: BasicCard;
  address: string | null;
  stats: Stat[];
  prices: PriceRow[];
  features: Fact[];
  featureExtras: Fact[];
  legal: Secret<Fact[]>;
  location: { map: MapBlock | null; parcel: Secret<{ line: string; approximate: boolean }>; notes: string[] } | null;
  deals: DealsBody | null;
  auction: { when: { day: string; month: string; dateLine: string; days: number | null } | null; status: string | null; receiver: ReceiverField[] | null; sourceUrl: string | null } | null;
  documents: { names: string[] } | null;
  tabs: MockTab[];
  activeTab: MockTabId;
};

const ESTIMATE_LABEL = "הערכה גסה לפי עסקאות באזור";
const ESTIMATE_NOTE = "לפי חציון ₪ למ״ר בעסקאות בגודל דומה באזור (או כל העסקאות כשאין מספיק), כפול שטח הנכס";
const ESTIMATE_DISCLAIMER = "זו אינה שומת שמאי.";

const TAB_LABELS: Record<MockTabId, string> = {
  overview: "סקירה",
  legal: "מצב משפטי",
  location: "מיקום ותכנון",
  deals: "עסקאות באזור",
  auction: "פרטי המכרז",
  documents: "מסמכים",
};

const TAB_SHORT_LABELS: Record<MockTabId, string> = {
  overview: "סקירה",
  legal: "משפטי",
  location: "מיקום",
  deals: "עסקאות",
  auction: "מכרז",
  documents: "מסמכים",
};

function tab(id: MockTabId): MockTab {
  return { id, label: TAB_LABELS[id], shortLabel: TAB_SHORT_LABELS[id] };
}

const STATUSES = new Set<PropertyStatus>(["new", "pending_approval", "active", "closed", "not_relevant"]);

function blank<T>(): Secret<T> {
  return { state: "hidden" };
}

function show<T>(value: T | null): Secret<T> {
  if (value == null) return blank();
  return { state: "open", value };
}

function textOrNull(value: string | null | undefined): string | null {
  const cleaned = value ? redactPersonal(value) : "";
  return cleaned || null;
}

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function buildMockPropertyView(input: {
  property: MockProperty;
  details: MockPropertyDetails | null;
  comps: readonly MockComp[];
  parcel: ParcelFeature | null;
  requestedTab: string | null;
}): MockPropertyView {
  const { property, details, comps, parcel } = input;
  const features = details?.features ?? null;
  const notes = details?.notes ?? null;
  const plotSized = sizeIsPlot(notes);
  const offers = details?.min_price == null ? plotOffersFromNotes(notes) : null;
  const rooms = finite(features?.rooms) ?? finite(property.rooms);
  const areas = areaStats(property, features, plotSized, offers != null);
  const floor = floorStat(details, features, notes);
  const typeLabel = features?.property_type_he?.trim() || propertyTypeLabel(property.property_type);
  const documentTitle = mockDocumentTitle(property, details);
  const published = textOrNull(property.title);
  const heading = published ?? documentTitle;
  const titleParts = splitParcelTitle(heading);
  const address = textOrNull(property.address) ?? property.city;
  const auctionLine = property.auction_at ? (auctionDateBlock(property.auction_at)?.dateLine ?? null) : null;
  const sizeStat = areas[0];
  const basic: BasicCard = {
    typeLabel,
    city: property.city,
    street: streetName(property.address),
    size: sizeStat ? glueUnits(`${formatQuantity(sizeStat.value)} ${sizeStat.label}`) : null,
    rooms: rooms != null ? formatQuantity(rooms) : null,
    auction: auctionLine,
  };

  const prices = priceRows(details, property, offers);
  const stats: Stat[] = [
    ...(rooms != null ? [{ label: "חדרים", value: formatQuantity(rooms), suffix: null }] : []),
    ...areas.map((area) => ({ label: area.label, value: formatQuantity(area.value), suffix: null })),
    ...(floor ? [floor] : []),
  ];
  const parcelIdentity = shownParcel(property);
  const keyFacts = overviewFacts({
    typeLabel,
    city: property.city,
    street: basic.street,
    size: basic.size,
    roomsLabel: basic.rooms,
    showSizeAndRoomsInFacts: stats.length < 2,
    parcel: parcelIdentity,
    auction: auctionLine,
    prices,
  });
  const noted = notedParcel(titleParts.parcelNote, keyFacts);
  const featureCells = featureTable(features);
  const extras = featureExtras(features);
  const legal = legalView(details);
  const location = locationView(property, parcel, address);
  const deals = dealsView(property, comps, plotSized);
  const auction = auctionView(property, details);
  const documents = documentsView(property, details);

  const hasOverview = keyFacts.length > 0 || featureCells.length > 0 || extras.length > 0 || stats.length >= 2;
  const tabs: MockTab[] = [];
  if (hasOverview) tabs.push(tab("overview"));
  if (legal.state !== "hidden") tabs.push(tab("legal"));
  if (location) tabs.push(tab("location"));
  if (deals) tabs.push(tab("deals"));
  if (auction) tabs.push(tab("auction"));
  if (documents) tabs.push(tab("documents"));

  const fallback = tabs[0]?.id ?? "overview";
  const requested = tabs.some((tab) => tab.id === input.requestedTab) ? (input.requestedTab as MockTabId) : fallback;
  const activeTab = tabs.some((tab) => tab.id === requested) ? requested : fallback;

  return {
    id: property.id,
    heading,
    headingMain: titleParts.main,
    headingNote: noted.note,
    documentTitle,
    badge: `מכירה בכינוס נכסים · ${typeLabel}`,
    keyFacts: noted.facts,
    basic,
    address,
    stats,
    prices,
    features: featureCells,
    featureExtras: extras,
    legal,
    location,
    deals,
    auction,
    documents,
    tabs,
    activeTab,
  };
}

function notedParcel(note: string | null, facts: readonly Fact[]): { note: string | null; facts: Fact[] } {
  if (!note) return { note: null, facts: [...facts] };
  const parcel = facts.find((fact) => fact.label.startsWith("גוש"));
  if (parcel && !sameParcelNumbers(note, parcel.value)) return { note: null, facts: [...facts] };
  if (!parcel) return { note, facts: [...facts] };
  const extra = parcelNoteRemainder(note);
  const next = [...facts];
  if (extra.plot && !next.some((fact) => fact.label === "מגרש" || fact.value.includes(extra.plot as string))) {
    const index = next.findIndex((fact) => fact.label.startsWith("גוש"));
    next.splice(index + 1, 0, { label: "מגרש", value: extra.plot });
  }
  return { note: extra.rest, facts: next };
}

function overviewFacts(input: {
  typeLabel: string;
  city: string | null;
  street: string | null;
  size: string | null;
  roomsLabel: string | null;
  showSizeAndRoomsInFacts: boolean;
  parcel: { line: string; approximate: boolean } | null;
  auction: string | null;
  prices: readonly PriceRow[];
}): Fact[] {
  const facts: Fact[] = [];
  if (input.typeLabel) facts.push({ label: "סוג", value: input.typeLabel });
  if (input.city) facts.push({ label: "עיר", value: input.city });
  if (input.street && input.street !== input.city) facts.push({ label: "רחוב", value: input.street });
  if (input.showSizeAndRoomsInFacts && input.size) facts.push({ label: "שטח", value: input.size });
  if (input.showSizeAndRoomsInFacts && input.roomsLabel) facts.push({ label: "חדרים", value: input.roomsLabel });
  if (input.parcel) {
    facts.push({
      label: input.parcel.approximate ? "גוש וחלקה, משוער" : "גוש וחלקה",
      value: input.parcel.line,
    });
  }
  if (input.auction) facts.push({ label: "מועד המכרז", value: input.auction });
  for (const price of input.prices) facts.push(price);
  return facts;
}

type AreaStat = { label: string; value: number; kind: "unit" | "plot" };

function areaStats(
  property: MockProperty,
  features: MockPropertyDetails["features"] | null,
  plotSized: boolean,
  splitPlots: boolean,
): AreaStat[] {
  if (splitPlots) return [];
  const rows: AreaStat[] = [];
  const registered = finite(features?.registered_area_sqm);
  const gross = finite(features?.gross_area_sqm);
  const area = finite(features?.area_sqm) ?? finite(property.size_sqm);
  const plot = finite(features?.plot_area_sqm);
  if (plotSized) {
    const value = plot ?? area;
    if (value != null) rows.push({ label: "מ״ר מגרש", value, kind: "plot" });
    return rows;
  }
  if (registered != null) rows.push({ label: "מ״ר רשום", value: registered, kind: "unit" });
  if (gross != null && gross !== registered) rows.push({ label: "מ״ר ברוטו", value: gross, kind: "unit" });
  if (rows.length === 0 && area != null) rows.push({ label: "מ״ר", value: area, kind: "unit" });
  if (plot != null && !rows.some((row) => row.value === plot)) rows.push({ label: "מ״ר מגרש", value: plot, kind: "plot" });
  return rows;
}

function floorStat(
  details: MockPropertyDetails | null,
  features: MockPropertyDetails["features"] | null,
  notes: string[] | null,
): Stat | null {
  if (floorIsAmbiguous(notes)) return null;
  const floor = finite(details?.floor) ?? finite(features?.floor);
  if (floor == null) return null;
  const building = finite(details?.building_floors) ?? finite(features?.building_floors);
  return {
    label: "קומה",
    value: floor === 0 ? "קרקע" : formatCount(floor),
    suffix: building != null ? ` / ${formatCount(building)}` : null,
  };
}

function priceRows(
  details: MockPropertyDetails | null,
  property: MockProperty,
  offers: ReturnType<typeof plotOffersFromNotes>,
): PriceRow[] {
  if (offers && offers.length >= 2) {
    return offers.map((offer) => {
      const row = formatPlotOffer(offer);
      return { label: glueUnits(row.label), value: glueUnits(row.value) };
    });
  }
  const min = finite(details?.min_price) ?? (details ? null : finite(property.min_price));
  if (min == null) return [];
  return [{ label: "מחיר מינימום", value: glueUnits(formatShekel(min)) }];
}

function featureTable(features: MockPropertyDetails["features"] | null): Fact[] {
  if (!features) return [];
  const cells: Fact[] = [];
  const push = (label: string, value: string | null) => {
    if (value) cells.push({ label, value });
  };
  push("מרפסת", textOrNull(features.balcony));
  push("חניה", parkingValue(features.parking, features.parking_spaces));
  if (features.elevator != null) push("מעלית", yesNo(features.elevator));
  if (features.mamad != null) push("ממ״ד", yesNo(features.mamad));
  push("מחסן", textOrNull(features.storage));
  const year = finite(features.year_built);
  const age = textOrNull(features.building_age_note);
  push("שנת בנייה", year != null ? String(year) : age);
  push("מצב הנכס", textOrNull(features.condition));
  const aspects = (features.aspects ?? []).map((item) => item.trim()).filter(Boolean);
  push("כיווני אוויר", aspects.length > 0 ? aspects.join(", ") : null);
  return cells;
}

function parkingValue(parking: string | null, spaces: number | null): string | null {
  const label = textOrNull(parking);
  const count = finite(spaces);
  if (!label) return count != null && count > 0 ? `${formatCount(count)} מקומות` : null;
  if (count == null || count <= 0 || label.includes(String(count))) return label;
  return `${label} · ${formatCount(count)}`;
}

function featureExtras(features: MockPropertyDetails["features"] | null): Fact[] {
  if (!features) return [];
  const rows: Fact[] = [];
  const units = finite(features.building_units);
  if (units != null) rows.push({ label: "יחידות בבניין", value: formatCount(units) });
  const position = textOrNull(features.building_position);
  if (position) rows.push({ label: "מיקום בבניין", value: position });
  const extras = uniqueStrings([...(features.other_features ?? []), ...(features.other_features_from_title ?? [])]);
  if (extras.length > 0) rows.push({ label: "עוד", value: extras.join(", ") });
  return rows;
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleaned = value.trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

function legalView(details: MockPropertyDetails | null): Secret<Fact[]> {
  const legal = details?.legal_status;
  if (!legal) return blank();
  const rows: Fact[] = [];
  const rights = textOrNull(legal.rights);
  if (rights) rows.push({ label: "זכויות", value: rights });
  if (legal.building_violations != null) rows.push({ label: "חריגות בנייה", value: violationLabel(legal.building_violations) });
  const occupancy = textOrNull(legal.occupancy);
  if (occupancy) rows.push({ label: "תפוסה", value: occupancy });
  if (legal.mortgage_liens != null) rows.push({ label: "שעבודים", value: violationLabel(legal.mortgage_liens) });
  if (legal.registry_notes != null) rows.push({ label: "הערות רשם", value: yesNo(legal.registry_notes) });
  const certificate = finite(legal.completion_certificate_year);
  if (certificate != null) rows.push({ label: "טופס 4", value: String(certificate) });
  for (const item of legal.other ?? []) {
    const label = textOrNull(item.label);
    const value = textOrNull(item.value);
    if (label && value) rows.push({ label, value });
  }
  if (rows.length === 0) return blank();
  return show(rows);
}

function locationView(
  property: MockProperty,
  parcel: ParcelFeature | null,
  address: string | null,
): MockPropertyView["location"] {
  const approximate = property.has_polygon && property.match_method !== "gush_chelka";
  const shown = shownParcel(property);
  const parcelSecret: Secret<{ line: string; approximate: boolean }> = shown
    ? show({ line: shown.line, approximate: shown.approximate })
    : blank();
  const geometry = parcel?.geometry ?? null;
  const map = mapBlock(property, geometry, approximate, address);
  const notes = locationNotes(property);
  if (!map && parcelSecret.state === "hidden" && notes.length === 0) return null;
  return { map, parcel: parcelSecret, notes };
}

function shownParcel(property: MockProperty): { line: string; approximate: boolean } | null {
  const approximate = property.has_polygon && property.match_method !== "gush_chelka";
  if (approximate && property.parcel_gush != null && property.parcel_chelka != null) {
    const line = parcelLine(property.parcel_gush, property.parcel_chelka, null);
    return line ? { line, approximate: true } : null;
  }
  const line = parcelLine(property.gush, property.helka, property.sub_helka);
  return line ? { line, approximate: false } : null;
}

function mapBlock(
  property: MockProperty,
  geometry: MapParcelGeometry | null,
  approximate: boolean,
  address: string | null,
): MapBlock | null {
  if (geometry) {
    const center =
      finite(property.parcel_centroid_lat) != null && finite(property.parcel_centroid_lon) != null
        ? { lat: property.parcel_centroid_lat as number, lng: property.parcel_centroid_lon as number }
        : finite(property.lat) != null && finite(property.lng) != null
          ? { lat: property.lat as number, lng: property.lng as number }
          : multiPolygonCenter(geometry);
    if (!center) return null;
    return {
      lat: center.lat,
      lng: center.lng,
      address: address ?? property.city ?? "",
      markerLabel: approximate ? "מיקום החלקה משוער" : "זה כאן",
      parcel: geometry,
    };
  }
  if (finite(property.lat) == null || finite(property.lng) == null) return null;
  return {
    lat: property.lat as number,
    lng: property.lng as number,
    address: address ?? property.city ?? "",
    markerLabel: "זה כאן",
    parcel: null,
  };
}

function locationNotes(property: MockProperty): string[] {
  const notes: string[] = [];
  if (property.flags.includes("geocode_city_level_only")) notes.push("המיקום ידוע ברמת היישוב בלבד.");
  if (property.flags.includes("multi_parcel_in_text")) notes.push("בטקסט המכרז מופיעה יותר מחלקה אחת, והמפה מציגה חלקה אחת.");
  return notes;
}

function dealsView(
  property: MockProperty,
  comps: readonly MockComp[],
  plotSized: boolean,
): MockPropertyView["deals"] {
  const listed = listedComps(property, comps);
  const hasStats = property.deals_count != null || listed.similar.length > 0 || listed.same.length > 0 || (property.same_parcel_deals ?? 0) > 0;
  if (!hasStats) return null;
  return dealsBody(property, listed.similar, listed.same, plotSized);
}

const MIN_COMP_AREA = 20;
const MAX_UNIT_DEAL = 50_000_000;

/** Rows shown in either comp list. Aggregates stay on the property and are not rebuilt from these rows. */
export function keepDisplayComp(comp: Pick<MockComp, "asset_area" | "deal_amount">, propertyType: MockProperty["property_type"]): boolean {
  const area = finite(comp.asset_area);
  if (area != null && area < MIN_COMP_AREA) return false;
  if ((propertyType === "apartment" || propertyType === "house") && comp.deal_amount > MAX_UNIT_DEAL) return false;
  return true;
}

function compIdentity(comp: Pick<MockComp, "deal_date" | "deal_amount" | "gush" | "chelka" | "sub_chelka">): string {
  return [comp.deal_date, comp.deal_amount, comp.gush, comp.chelka, comp.sub_chelka].join("|");
}

function listedComps(property: MockProperty, comps: readonly MockComp[]): { similar: MockComp[]; same: MockComp[] } {
  const ranked = (type: MockComp["comp_type"]) =>
    comps
      .filter((comp) => comp.comp_type === type && keepDisplayComp(comp, property.property_type))
      .sort((a, b) => a.rank - b.rank);
  const same = ranked("same_parcel").slice(0, 5);
  const seen = new Set(same.map(compIdentity));
  const similar = ranked("similar")
    .filter((comp) => !seen.has(compIdentity(comp)))
    .slice(0, 5);
  return { similar, same };
}

function dealsBody(
  property: MockProperty,
  similar: readonly MockComp[],
  same: readonly MockComp[],
  plotSized: boolean,
): DealsBody {
  const notes: string[] = [];
  if (property.flags.includes("type_filter_dropped") || property.type_filter === "no") {
    notes.push("העסקאות לא סוננו לפי סוג הנכס.");
  }
  return {
    summary: dealsSummary(property),
    medianAmount: money(property.median_amount),
    avgAmount: money(property.avg_amount),
    ppsqm: ppsqmBlock(property, [...similar, ...same]),
    similar: similarBlock(property),
    estimate: estimateBlock(property, plotSized),
    sameParcel: sameParcelBlock(property),
    similarListTitle: similar.length === 0 ? null : property.similar_count != null && property.similar_count > 0 ? "עסקאות דומות" : "עסקאות קרובות",
    sameParcelListTitle: same.length === 0 ? null : sameParcelListTitle(same),
    similarComps: similar.map(compRow),
    sameParcelComps: same.map(compRow),
    notes,
  };
}

function dealsSummary(property: MockProperty): string | null {
  const parts: string[] = [];
  if (property.deals_count != null) parts.push(`${formatCount(property.deals_count)} עסקאות`);
  if (property.radius === "settlement") parts.push("בכל היישוב");
  else if (property.radius != null) parts.push(`ברדיוס ${formatCount(property.radius)} מ׳`);
  if (property.window_years != null) {
    parts.push(property.window_years === 1 ? "בשנה האחרונה" : `ב־${formatCount(property.window_years)} השנים האחרונות`);
  }
  const from = property.deals_from ? formatDotDate(property.deals_from) : null;
  const to = property.deals_to ? formatDotDate(property.deals_to) : null;
  if (from && to) parts.push(`מ־${from} עד ${to}`);
  return parts.length > 0 ? parts.join(" ") : null;
}

function money(value: number | null): string | null {
  return finite(value) == null ? null : glueUnits(formatShekel(value as number));
}

function ppsqmBlock(property: MockProperty, comps: readonly MockComp[]): DealsBody["ppsqm"] {
  const median = finite(property.median_ppsqm);
  if (median == null) return null;
  const low = finite(property.p25_ppsqm);
  const high = finite(property.p75_ppsqm);
  const placed = low != null && high != null ? ppsqmPlacement(median, low, high, comps) : null;
  const lowMark = low == null ? null : shekelFigure(low);
  const highMark = high == null ? null : shekelFigure(high);
  const medianMark = shekelFigure(median);
  return {
    median: glueUnits(formatShekelPerSqm(median)),
    low: low == null ? null : glueUnits(formatShekelPerSqm(low)),
    high: high == null ? null : glueUnits(formatShekelPerSqm(high)),
    medianMark: placed ? medianMark : null,
    lowMark,
    highMark,
    rangeLine: low != null && high != null ? glueUnits(`${figureFormat.format(low)}–${figureFormat.format(high)} ₪ למ״ר`) : null,
    endsFit: placed != null && lowMark != null && highMark != null ? rangeEndsFit(placed.bandStart, placed.bandEnd, lowMark, highMark) : false,
    bandStart: placed?.bandStart ?? null,
    bandEnd: placed?.bandEnd ?? null,
    marker: placed?.marker ?? null,
  };
}

const figureFormat = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });

function shekelFigure(value: number): string {
  return glueUnits(`${figureFormat.format(value)} ₪`);
}

/**
 * Track is the comps' ₪/m² min–max when those exist, otherwise a quarter of the
 * interquartile range past each end. The scale always includes p25, p75, and the median.
 */
function ppsqmPlacement(
  median: number,
  low: number,
  high: number,
  comps: readonly MockComp[],
): { bandStart: number; bandEnd: number; marker: number } | null {
  const samples = comps.map((comp) => finite(comp.price_per_sqm)).filter((value): value is number => value != null && value > 0);
  const iqr = high - low;
  let scaleMin = samples.length > 0 ? Math.min(...samples) : low - 0.25 * iqr;
  let scaleMax = samples.length > 0 ? Math.max(...samples) : high + 0.25 * iqr;
  scaleMin = Math.min(scaleMin, low, median);
  scaleMax = Math.max(scaleMax, high, median);
  if (!(scaleMax > scaleMin)) return null;
  const place = (value: number) => Math.min(1, Math.max(0, (value - scaleMin) / (scaleMax - scaleMin)));
  return { bandStart: place(low), bandEnd: place(high), marker: place(median) };
}

function similarBlock(property: MockProperty): DealsBody["similar"] {
  if (property.similar_count == null) return null;
  if (property.similar_count === 0) return { countLabel: "אין עסקאות בגודל דומה", ppsqm: null, amount: null };
  return {
    countLabel: `${formatCount(property.similar_count)} עסקאות בגודל דומה`,
    ppsqm: moneyPerSqm(property.similar_median_ppsqm),
    amount: money(property.similar_median_amount),
  };
}

function moneyPerSqm(value: number | null): string | null {
  return finite(value) == null ? null : glueUnits(formatShekelPerSqm(value as number));
}

function estimateBlock(property: MockProperty, plotSized: boolean): EstimateBlock {
  const eligible = (property.property_type === "apartment" || property.property_type === "house") && !plotSized;
  const amount = finite(property.est_value);
  if (!eligible || amount == null) return { state: "hidden" };
  const ratio = finite(property.min_price_vs_est);
  const gap =
    ratio != null && finite(property.min_price) != null
      ? `מחיר המינימום הוא ${new Intl.NumberFormat("he-IL", { style: "percent", maximumFractionDigits: 0 }).format(ratio)} מההערכה הגסה.`
      : null;
  return { state: "open", label: ESTIMATE_LABEL, amount: glueUnits(formatShekel(amount)), note: ESTIMATE_NOTE, disclaimer: ESTIMATE_DISCLAIMER, gap };
}

function sameParcelBlock(property: MockProperty): DealsBody["sameParcel"] {
  if (property.same_parcel_deals == null) return { state: "hidden" };
  if (property.same_parcel_deals === 0) return { state: "none" };
  return {
    state: "stats",
    countLabel: `${formatCount(property.same_parcel_deals)} עסקאות באותה חלקה`,
    lastDate: property.same_parcel_last_date ? formatDotDate(property.same_parcel_last_date) : null,
    ppsqm: moneyPerSqm(property.same_parcel_median_ppsqm),
    amount: money(property.same_parcel_median_amount),
  };
}

function sameParcelListTitle(rows: readonly MockComp[]): string {
  const years = rows.map((row) => Number(row.deal_date.slice(0, 4))).filter((year) => Number.isInteger(year) && year > 1900);
  if (years.length === 0) return "עסקאות קודמות בחלקה";
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? `עסקאות קודמות בחלקה · ${min}` : `עסקאות קודמות בחלקה · ${min}–${max}`;
}

function compRow(comp: MockComp): CompRow {
  const rooms = finite(comp.room_num);
  const area = finite(comp.asset_area);
  const distance = finite(comp.distance_m);
  return {
    key: `${comp.comp_type}-${comp.rank}`,
    date: formatDotDate(comp.deal_date) ?? comp.deal_date,
    amount: glueUnits(formatShekel(comp.deal_amount)),
    area: area != null && area > 0 ? glueUnits(formatSqm(area)) : null,
    rooms: rooms != null && rooms > 0 ? `${formatQuantity(rooms)} חדרים` : null,
    ppsqm: glueUnits(formatShekelPerSqm(comp.price_per_sqm)),
    nature: textOrNull(comp.deal_nature),
    distance: distance != null && distance > 0 ? `${formatCount(distance)} מ׳` : null,
  };
}

function auctionView(property: MockProperty, details: MockPropertyDetails | null): MockPropertyView["auction"] {
  const block = property.auction_at ? auctionDateBlock(property.auction_at) : null;
  const stamp = property.auction_at ? normalizedTimestamp(property.auction_at) : null;
  const when = block
    ? { ...block, days: stamp ? daysToAuction(stamp) : null }
    : null;
  const statusLabel = property.status && STATUSES.has(property.status as PropertyStatus) ? propertyStatusLabel(property.status as PropertyStatus) : null;
  const status = when != null && when.days != null && when.days < 0 ? null : statusLabel;
  const receiver = receiverFields(details);
  const sourceUrl = details?.source_url ? safeHttpUrl(details.source_url) : null;
  if (!when && !status && !receiver && !sourceUrl) return null;
  return { when, status, receiver, sourceUrl };
}

function receiverFields(details: MockPropertyDetails | null): ReceiverField[] | null {
  const receiver = details?.receiver;
  if (!receiver) return null;
  const fields: ReceiverField[] = [];
  const push = (key: ReceiverField["key"], label: string, value: string | null) => {
    const cleaned = value?.trim() ?? "";
    if (!cleaned) return;
    fields.push({ key, label, value: cleaned });
  };
  push("office", "משרד", receiver.office);
  push("name", "שם", receiver.name);
  push("phone", "טלפון", receiver.phone);
  push("email", "אימייל", receiver.email);
  return fields.length > 0 ? fields : null;
}

function documentsView(property: MockProperty, details: MockPropertyDetails | null): MockPropertyView["documents"] {
  const place = { street: streetName(property.address), city: property.city, address: property.address };
  const names = (details?.documents ?? [])
    .map((document) => displayDocumentName(document.title, document.doc_type_he, place))
    .filter((name): name is string => Boolean(name));
  if (names.length === 0) return null;
  return { names };
}

/** Browser title. Built only from public fields, and it does not read the clock. */
export function mockDocumentTitle(property: MockProperty, details: MockPropertyDetails | null): string {
  const features = details?.features ?? null;
  const notes = details?.notes ?? null;
  const offers = details?.min_price == null ? plotOffersFromNotes(notes) : null;
  const rooms = finite(features?.rooms) ?? finite(property.rooms);
  const areas = areaStats(property, features, sizeIsPlot(notes), offers != null);
  const titleArea = areas.find((area) => area.kind === "unit") ?? areas.find((area) => area.kind === "plot") ?? null;
  return genericTitle({
    propertyType: property.property_type,
    typeLabel: propertyTypeLabel(property.property_type),
    rooms,
    area: titleArea ? { value: titleArea.value, kind: titleArea.kind } : null,
    city: property.city,
  });
}

export function mockPropertyHref(id: string, access: "opened" | "locked", tab: MockTabId): string {
  const params = new URLSearchParams();
  if (access === "locked") params.set("access", "locked");
  else if (tab !== "overview") params.set("tab", tab);
  const query = params.toString();
  return query ? `/mock/property/${id}?${query}` : `/mock/property/${id}`;
}
