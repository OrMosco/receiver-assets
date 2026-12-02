#!/usr/bin/env python3
"""
Builds region and municipality artifacts from data/municipalities-regions.geojson:
  1. db/seed_regions.sql — idempotent SQL upsert for regions, municipalities, and
     backfill UPDATE on properties with lat/lng.
  2. web/public/geo/regions.geojson — dissolved, topology-simplified (mapshaper)
     regions layer for Mapbox (target 150-250 KB, 5-decimal coords).
  3. web/public/geo/municipalities.geojson — topology-simplified municipalities
     layer for alert drill-down (<600 KB, 5-decimal coords).
"""

from __future__ import annotations

import json
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any

from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.ops import polylabel, unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
SOURCE_GEOJSON = ROOT / "data" / "municipalities-regions.geojson"
SEED_SQL_OUT = ROOT / "db" / "seed_regions.sql"
REGIONS_GEOJSON_OUT = ROOT / "web" / "public" / "geo" / "regions.geojson"
MUNIS_GEOJSON_OUT = ROOT / "web" / "public" / "geo" / "municipalities.geojson"

MUNI_UUID_NS = uuid.UUID("7f3d5a80-4b21-4c9a-9e12-000000000026")

REGION_SORT_ORDER = {
    "golan_upper_galilee": 1,
    "haifa": 2,
    "sharon": 3,
    "herzliya_ramat_hasharon": 4,
    "tel_aviv": 5,
    "ramat_gan_givatayim": 6,
    "gush_dan": 7,
    "coastal_plain": 8,
    "jerusalem": 9,
    "jerusalem_surroundings": 10,
    "beer_sheva": 11,
    "judean_desert_arava_negev": 12,
    "eilat": 13,
}


def sql_str(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def round_coords(obj: Any, decimals: int = 5) -> Any:
    if isinstance(obj, list):
        return [round_coords(x, decimals) for x in obj]
    if isinstance(obj, float):
        return round(obj, decimals)
    return obj


def _collect_polygons(geom: Any, out: list[Polygon]) -> None:
    if isinstance(geom, Polygon):
        if not geom.is_empty and geom.area > 0:
            out.append(geom)
    elif hasattr(geom, "geoms"):
        for g in geom.geoms:
            _collect_polygons(g, out)


def ensure_multipolygon(geom: Any) -> MultiPolygon:
    if not geom.is_valid:
        geom = make_valid(geom)
    polys: list[Polygon] = []
    _collect_polygons(geom, polys)
    if not polys:
        raise ValueError(f"Expected polygon geometry, got {geom.geom_type}")
    return MultiPolygon(polys)


def label_point(geom: MultiPolygon) -> tuple[float, float]:
    largest = max(geom.geoms, key=lambda p: p.area)
    pt = polylabel(largest, tolerance=0.001)
    return round(pt.y, 5), round(pt.x, 5)


def run_mapshaper(input_path: Path, args: list[str], output_path: Path) -> None:
    cmd = ["npx", "--yes", "mapshaper", str(input_path), *args, "-o", str(output_path), "precision=0.00001", "format=geojson"]
    subprocess.run(cmd, check=True)


def main() -> None:
    with SOURCE_GEOJSON.open(encoding="utf-8") as f:
        source = json.load(f)

    seen_munis: set[str] = set()
    municipalities: list[dict[str, Any]] = []
    region_names: dict[str, str] = {}
    region_geoms: dict[str, list[Any]] = {}

    skipped_null_geom = 0
    skipped_tlv_dup = 0

    for feat in source["features"]:
        geom_raw = feat.get("geometry")
        props = feat.get("properties") or {}
        if geom_raw is None:
            skipped_null_geom += 1
            continue

        muni_name = str(props["muni_name"]).strip()
        raw_region_id = str(props["region_id"]).strip()
        raw_region_name = str(props["region_name_he"]).strip()
        region_basis = str(props["region_basis"]).strip()

        if raw_region_id.startswith("tlv_"):
            region_id = "tel_aviv"
            region_name_he = "תל אביב - יפו"
        else:
            region_id = raw_region_id
            region_name_he = raw_region_name

        if muni_name in seen_munis:
            skipped_tlv_dup += 1
            continue
        seen_munis.add(muni_name)

        geom = ensure_multipolygon(shape(geom_raw))
        muni_id = str(uuid.uuid5(MUNI_UUID_NS, muni_name))
        lat, lng = label_point(geom)

        region_names[region_id] = region_name_he
        region_geoms.setdefault(region_id, []).append(geom)

        municipalities.append(
            {
                "id": muni_id,
                "name_he": muni_name,
                "region_id": region_id,
                "region_name_he": region_name_he,
                "region_basis": region_basis,
                "label_lat": lat,
                "label_lng": lng,
                "geometry": geom_raw,
            }
        )

    municipalities.sort(key=lambda m: m["name_he"])

    regions: list[dict[str, Any]] = []
    for region_id in sorted(region_names.keys(), key=lambda r: (REGION_SORT_ORDER.get(r, 999), r)):
        merged = ensure_multipolygon(unary_union(region_geoms[region_id]))
        lat, lng = label_point(merged)
        minx, miny, maxx, maxy = (round(v, 5) for v in merged.bounds)
        regions.append(
            {
                "id": region_id,
                "name_he": region_names[region_id],
                "sort_order": REGION_SORT_ORDER.get(region_id, 999),
                "label_lat": lat,
                "label_lng": lng,
                "bbox": [minx, miny, maxx, maxy],
            }
        )

    region_meta_by_id = {r["id"]: r for r in regions}

    # Build simplified front-end GeoJSON files via mapshaper (topology-preserving)
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        clean_path = tmp / "clean.geojson"
        regions_raw_out = tmp / "regions_simplified.geojson"
        munis_raw_out = tmp / "munis_simplified.geojson"

        clean_fc = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {
                        "id": m["id"],
                        "name_he": m["name_he"],
                        "region_id": m["region_id"],
                        "region_name_he": m["region_name_he"],
                    },
                    "geometry": m["geometry"],
                }
                for m in municipalities
            ],
        }
        clean_path.write_text(json.dumps(clean_fc, ensure_ascii=False), encoding="utf-8")

        run_mapshaper(
            clean_path,
            ["-clean", "-dissolve", "region_id", "copy-fields=region_name_he", "-simplify", "45%", "keep-shapes"],
            regions_raw_out,
        )
        run_mapshaper(
            clean_path,
            ["-clean", "-simplify", "35%", "keep-shapes"],
            munis_raw_out,
        )

        regions_gj = json.loads(regions_raw_out.read_text(encoding="utf-8"))
        out_region_features = []
        for feat in regions_gj["features"]:
            rid = feat["properties"]["region_id"]
            meta = region_meta_by_id[rid]
            geom = ensure_multipolygon(shape(feat["geometry"]))
            geom_json = mapping(geom)
            geom_json["coordinates"] = round_coords(geom_json["coordinates"], 5)
            out_region_features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "id": rid,
                        "name_he": meta["name_he"],
                        "sort_order": meta["sort_order"],
                        "label_lat": meta["label_lat"],
                        "label_lng": meta["label_lng"],
                        "bbox": meta["bbox"],
                    },
                    "geometry": geom_json,
                }
            )
        out_region_features.sort(key=lambda f: f["properties"]["sort_order"])
        REGIONS_GEOJSON_OUT.parent.mkdir(parents=True, exist_ok=True)
        REGIONS_GEOJSON_OUT.write_text(
            json.dumps({"type": "FeatureCollection", "features": out_region_features}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

        munis_gj = json.loads(munis_raw_out.read_text(encoding="utf-8"))
        out_muni_features = []
        for feat in munis_gj["features"]:
            p = feat["properties"]
            geom = ensure_multipolygon(shape(feat["geometry"]))
            geom_json = mapping(geom)
            geom_json["coordinates"] = round_coords(geom_json["coordinates"], 5)
            out_muni_features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "id": p["id"],
                        "name_he": p["name_he"],
                        "region_id": p["region_id"],
                    },
                    "geometry": geom_json,
                }
            )
        out_muni_features.sort(key=lambda f: f["properties"]["name_he"])
        MUNIS_GEOJSON_OUT.parent.mkdir(parents=True, exist_ok=True)
        MUNIS_GEOJSON_OUT.write_text(
            json.dumps({"type": "FeatureCollection", "features": out_muni_features}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    # Write db/seed_regions.sql
    lines: list[str] = [
        "-- Generated by scripts/build-regions.py from data/municipalities-regions.geojson.",
        "-- Do not edit by hand. Idempotent upsert of regions, municipalities, and",
        "-- backfill of existing properties that already have lat/lng.",
        "--",
        "-- Do not add BEGIN/COMMIT here: apply26.mjs runs this inside a transaction.",
        "",
        "SET LOCAL search_path = public, extensions;",
        "",
        "INSERT INTO regions (id, name_he, sort_order, label_lat, label_lng, bbox)",
        "VALUES",
    ]

    for idx, r in enumerate(regions):
        comma = "," if idx < len(regions) - 1 else ""
        bbox_sql = "ARRAY[" + ", ".join(str(x) for x in r["bbox"]) + "]::double precision[]"
        lines.append(
            f"  ({sql_str(r['id'])}, {sql_str(r['name_he'])}, {r['sort_order']}, {r['label_lat']}, {r['label_lng']}, {bbox_sql}){comma}"
        )

    lines.extend(
        [
            "ON CONFLICT (id) DO UPDATE SET",
            "  name_he = EXCLUDED.name_he,",
            "  sort_order = EXCLUDED.sort_order,",
            "  label_lat = EXCLUDED.label_lat,",
            "  label_lng = EXCLUDED.label_lng,",
            "  bbox = EXCLUDED.bbox;",
            "",
        ]
    )

    for m in municipalities:
        geom_compact = json.dumps(m["geometry"], separators=(",", ":"))
        lines.extend(
            [
                "INSERT INTO municipalities (id, name_he, region_id, region_basis, geom, label_lat, label_lng)",
                "VALUES (",
                f"  {sql_str(m['id'])}::uuid,",
                f"  {sql_str(m['name_he'])},",
                f"  {sql_str(m['region_id'])},",
                f"  {sql_str(m['region_basis'])},",
                f"  ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON({sql_str(geom_compact)}), 4326)),",
                f"  {m['label_lat']},",
                f"  {m['label_lng']}",
                ")",
                "ON CONFLICT (id) DO UPDATE SET",
                "  name_he = EXCLUDED.name_he,",
                "  region_id = EXCLUDED.region_id,",
                "  region_basis = EXCLUDED.region_basis,",
                "  geom = EXCLUDED.geom,",
                "  label_lat = EXCLUDED.label_lat,",
                "  label_lng = EXCLUDED.label_lng;",
                "",
            ]
        )

    lines.extend(
        [
            "-- Backfill existing properties with coordinates. Disables properties_before_write",
            "-- so updated_at and dedup_key stay untouched on existing listings.",
            "ALTER TABLE properties DISABLE TRIGGER properties_before_write;",
            "",
            "UPDATE properties p",
            "SET",
            "  municipality_id = matched.muni_id,",
            "  region_id = matched.region_id",
            "FROM (",
            "  SELECT",
            "    pr.id AS prop_id,",
            "    COALESCE(m_exact.id, m_near.id) AS muni_id,",
            "    COALESCE(m_exact.region_id, m_near.region_id) AS region_id",
            "  FROM properties pr",
            "  LEFT JOIN LATERAL (",
            "    SELECT mu.id, mu.region_id",
            "    FROM municipalities mu",
            "    WHERE ST_Covers(mu.geom, ST_SetSRID(ST_MakePoint(pr.lng, pr.lat), 4326))",
            "    ORDER BY mu.name_he, mu.id",
            "    LIMIT 1",
            "  ) m_exact ON true",
            "  LEFT JOIN LATERAL (",
            "    SELECT mu.id, mu.region_id",
            "    FROM municipalities mu",
            "    WHERE m_exact.id IS NULL",
            "      AND ST_DWithin(mu.geom, ST_SetSRID(ST_MakePoint(pr.lng, pr.lat), 4326), 0.03)",
            "      AND ST_DWithin(mu.geom::geography, ST_SetSRID(ST_MakePoint(pr.lng, pr.lat), 4326)::geography, 2000)",
            "    ORDER BY ST_Distance(mu.geom::geography, ST_SetSRID(ST_MakePoint(pr.lng, pr.lat), 4326)::geography), mu.name_he, mu.id",
            "    LIMIT 1",
            "  ) m_near ON true",
            "  WHERE pr.lat IS NOT NULL AND pr.lng IS NOT NULL",
            ") matched",
            "WHERE p.id = matched.prop_id",
            "  AND (",
            "    p.municipality_id IS DISTINCT FROM matched.muni_id",
            "    OR p.region_id IS DISTINCT FROM matched.region_id",
            "  );",
            "",
            "ALTER TABLE properties ENABLE TRIGGER properties_before_write;",
            "",
        ]
    )

    SEED_SQL_OUT.parent.mkdir(parents=True, exist_ok=True)
    SEED_SQL_OUT.write_text("\n".join(lines), encoding="utf-8")

    print(f"Skipped null-geom features: {skipped_null_geom}, TLV duplicates: {skipped_tlv_dup}")
    print(f"Regions: {len(regions)}, Municipalities: {len(municipalities)}")
    print(f"Wrote {SEED_SQL_OUT} ({SEED_SQL_OUT.stat().st_size} bytes)")
    print(f"Wrote {REGIONS_GEOJSON_OUT} ({REGIONS_GEOJSON_OUT.stat().st_size} bytes)")
    print(f"Wrote {MUNIS_GEOJSON_OUT} ({MUNIS_GEOJSON_OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
