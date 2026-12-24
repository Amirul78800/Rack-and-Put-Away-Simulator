"""Generate multi-revision rack_master.json and static day0..day5 snapshots for rack-viz & rack-viz-static."""

import json
import os
import re
import shutil
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import simulate_l2a3_openmes as sim

VERSIONS = [
    {
        "key": "rev02_1",
        "label": "Rev 02.1 (Latest · 5 Bending Moves)",
        "short_label": "Rev 02.1",
        "title": "Level 2 Area 3 — 5D Raw Material Racking Plan (Rev 02.1)",
        "subtitle_tag": "5 L2A3 Bending-Mitigation Moves · 4-Zone Official",
        "xlsx": os.path.join(ROOT_DIR, "Storage Plan", "Vendor_Racking_Plan_5D_Rev02.1.xlsx"),
        "layout": "titan",
        "live_supported": True,
        "is_latest": True,
    },
    {
        "key": "rev02_0",
        "label": "Rev 02.0 (4-Zone + Z1R6=9 Bays)",
        "short_label": "Rev 02.0",
        "title": "Level 2 Area 3 — 5D Raw Material Racking Plan (Rev 02.0)",
        "subtitle_tag": "Zoning Harmonized + Z1R6 9-Bay Archive",
        "xlsx": os.path.join(ROOT_DIR, "Storage Plan", "Vendor_Racking_Plan_5D_Rev02.0.xlsx"),
        "layout": "titan",
        "live_supported": False,
        "is_latest": False,
    },
    {
        "key": "rev01_17",
        "label": "Rev 01.17 (Titan CAD · Z1R6=8 Bays)",
        "short_label": "Rev 01.17",
        "title": "Level 2 Area 3 — 5D Raw Material Racking Plan (Rev 01.17)",
        "subtitle_tag": "Initial Titan Dec 11 CAD · Z1R6 8-Bay Archive",
        "xlsx": os.path.join(ROOT_DIR, "Storage Plan", "Vendor_Racking_Plan_5D_Rev01.17.xlsx"),
        "layout": "titan",
        "live_supported": False,
        "is_latest": False,
    },
    {
        "key": "rev01_15",
        "label": "Rev 01.15 (Legacy Row 1–12 Layout)",
        "short_label": "Rev 01.15",
        "title": "Level 2 Area 3 — 5D Raw Material Racking Plan (Rev 01.15)",
        "subtitle_tag": "Legacy Pre-Titan CAD (Row 1–12) Archive",
        "xlsx": os.path.join(ROOT_DIR, "Storage Plan", "Vendor_Racking_Plan_5D_Rev01.15.xlsx"),
        "layout": "legacy_v9",
        "live_supported": False,
        "is_latest": False,
    },
]


def parse_layout_coords(loc: dict) -> dict:
    lid = loc["location_id"]
    if lid.startswith("HWY-FLOOR-"):
        idx = int(lid.split("-")[-1])
        return {"group_key": "HWY-FLOOR", "group_label": "Zone 3 · Highway Floor", "bay": idx, "tier": 1}
    if lid.startswith(("Z3R4-", "Z3R5-")):
        m = re.match(r"Z3R(\d+)-R(\d+)-L(\d+)", lid)
        row_n = int(m.group(1))
        return {
            "group_key": "HWY-FLOOR",
            "group_label": "Zone 3B · Highway Floor (Z3R4/Z3R5)",
            "zone_num": 3,
            "row_code": f"Z3R{row_n}",
            "bay": 1 if row_n == 4 else 2,
            "tier": int(m.group(3)),
        }
    if lid.startswith("CANT-R"):
        m = re.match(r"CANT-R(\d+)-L(\d+)", lid)
        c_num = int(m.group(1))
        return {
            "group_key": f"CANT-R{c_num:02d}",
            "group_label": f"Zone 3 · Cantilever Bay R{c_num:02d}",
            "bay": c_num,
            "tier": int(m.group(2)),
        }
    if lid.startswith("CANT"):
        m = re.match(r"CANT(\d+)-L(\d+)", lid)
        c_num = int(m.group(1))
        return {
            "group_key": f"CANT{c_num}",
            "group_label": f"Zone 4 · Cantilever Set {c_num}",
            "zone_num": 4,
            "row_code": f"CANT{c_num}",
            "bay": c_num,
            "tier": int(m.group(2)),
        }
    mz = re.match(r"Z(\d+)R(\d+)-R(\d+)-L(\d+)", lid)
    if mz:
        zone_n, row_n, rack_n, tier_n = int(mz.group(1)), int(mz.group(2)), int(mz.group(3)), int(mz.group(4))
        return {
            "group_key": f"Z{zone_n}R{row_n}",
            "group_label": f"{loc['zone']} · Z{zone_n}R{row_n} ({loc['rack_type']})",
            "zone_num": zone_n,
            "row_code": f"Z{zone_n}R{row_n}",
            "row_in_zone": row_n,
            "bay": rack_n,
            "tier": tier_n,
        }
    m = re.match(r"R(\d+)-R(\d+)-L(\d+)", lid)
    if m:
        row_n, rack_n, tier_n = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return {
            "group_key": f"ROW-{row_n:02d}",
            "group_label": f"{loc['zone']} · Row {row_n} ({loc['rack_type']})",
            "row_num": row_n,
            "bay": rack_n,
            "tier": tier_n,
        }
    return {"group_key": "OTHER", "group_label": loc["zone"], "bay": 1, "tier": 1}


def build_master_for_version(ver: dict) -> dict:
    data = sim.load_workbooks(ver["xlsx"])
    val = sim.validate_slotting_rules(data)
    assert val["violations"] == [], f"{ver['key']} violations: {val['violations']}"

    pnm_codes = {
        "PNM 16ft MID - GPN 1257042": "PNM-16FT-MID",
        "PNM 16ft OT - GPN 1257045": "PNM-16FT-OT",
        "PNM 21ft OT - GPN 1257046": "PNM-21FT-OT",
        "PNM 24ft CM - GPN 1257048 / 1257050": "PNM-24FT-CM",
    }

    sku_kits = {}
    for pnm_name, comps in data["pnm_boms"].items():
        code = pnm_codes[pnm_name]
        for tag in comps:
            sku_kits.setdefault(tag, []).append(code)

    locations_out = []
    for loc in data["locations"]:
        coords = parse_layout_coords(loc)
        locations_out.append({**loc, **coords})

    skus_out = {}
    for tag, s in sorted(data["skus"].items()):
        skus_out[tag] = {
            **s,
            "pnm_kits": sorted(sku_kits.get(tag, [])),
            "burndown": {str(d): data["burndown_5d"][tag][d] for d in range(6)},
        }

    days_out = {}
    for d in range(6):
        lots, info = sim.allocate_day_quantities(data["skus"], val["unit_slots"], data["burndown_5d"], d)
        active_lots = [l for l in lots if l["quantity_available"] > 1e-6]
        exact_mass = round(sum(l["unit_wt_kg"] for l in active_lots), 2)
        slot_sum = sim.summarize_slots(data["locations"], info["occupied_by_loc"])
        slot_sum["active_mass_kg"] = exact_mass

        lot_map = {
            l["lot_number"]: {
                "lot_number": l["lot_number"],
                "location_id": l["location_id"],
                "slot_pos": l["slot_pos"],
                "tag": l["tag"],
                "qty": l["quantity_available"],
                "unit_wt_kg": l["unit_wt_kg"],
                "status": l["status"],
            }
            for l in lots
        }
        days_out[str(d)] = {
            "day": d,
            "summary": {
                **slot_sum,
                "total_pieces": round(sum(l["quantity_available"] for l in lots), 2),
                "slot_cap": val["totals"]["slot_cap"],
            },
            "lots": lot_map,
            "reorder_alerts": info["reorder_alerts"],
        }

    return {
        "meta": {
            "version": ver["key"],
            "version_label": ver["label"],
            "layout": ver["layout"],
            "live_supported": ver["live_supported"],
            "title": ver["title"],
            "audit_baseline": val["totals"],
            "pnm_kits": [
                {"code": code, "name": name, "sku_count": len(data["pnm_boms"][name])}
                for name, code in sorted(pnm_codes.items(), key=lambda x: x[1])
            ],
        },
        "locations": locations_out,
        "skus": skus_out,
        "days": days_out,
    }


def build_static_day_state(master: dict, day_num: int) -> dict:
    """Produce the same enriched API payload structure as rack-viz/app/server.py for static day0..day5 snapshots."""
    locations = master["locations"]
    skus = master["skus"]
    meta = master["meta"]
    mode = f"day{day_num}"
    lot_map = master["days"][str(day_num)]["lots"]

    sku_qty = {tag: 0.0 for tag in skus}
    sku_units = {tag: 0 for tag in skus}

    enriched_locs = []
    total_units = 0
    total_pieces = 0.0
    total_mass = 0.0
    strict_used = 0
    phys_used = 0
    freed_locs = 0
    swl_breaches = 0

    for loc in locations:
        lid = loc["location_id"]
        s1_lot = lot_map.get(f"{lid}-S1")
        s2_lot = lot_map.get(f"{lid}-S2")

        s1_qty = float(s1_lot["qty"]) if s1_lot else 0.0
        s2_qty = float(s2_lot["qty"]) if s2_lot else 0.0
        s1_active = s1_qty > 1e-6
        s2_active = s2_qty > 1e-6

        if s1_active and s1_lot and s1_lot["tag"] in sku_qty:
            sku_qty[s1_lot["tag"]] += s1_qty
            sku_units[s1_lot["tag"]] += 1
        if s2_active and s2_lot and s2_lot["tag"] in sku_qty:
            sku_qty[s2_lot["tag"]] += s2_qty
            sku_units[s2_lot["tag"]] += 1

        occ_u = (1 if s1_active else 0) + (1 if s2_active else 0)
        loc_pieces = round(s1_qty + s2_qty, 3)

        loc_mass = 0.0
        if s1_active:
            loc_mass += loc["slot1_wt_kg"]
        if s2_active:
            loc_mass += loc["slot2_wt_kg"]
        loc_mass = round(loc_mass, 2)

        if loc["units_on_level"] == 0 or occ_u == 0:
            loc_strict = 0
            loc_phys = 0
            if loc["units_on_level"] > 0:
                freed_locs += 1
        elif occ_u == loc["units_on_level"]:
            loc_strict = loc["strict_slots_used"]
            loc_phys = loc["phys_slots_used"]
        else:
            if loc["slot_mode"] == "CANT":
                loc_strict = 3
                loc_phys = 3
            else:
                loc_strict = 1
                loc_phys = 1

        swl = loc["level_swl_kg"] or 1.0
        swl_pct = round(loc_mass / swl * 100.0, 1)
        if loc_mass > swl + 1e-6:
            swl_breaches += 1

        total_units += occ_u
        total_pieces += loc_pieces
        total_mass += loc_mass
        strict_used += loc_strict
        phys_used += loc_phys

        enriched_locs.append({
            **loc,
            "active_units": occ_u,
            "active_pieces": loc_pieces,
            "active_mass_kg": loc_mass,
            "swl_pct": swl_pct,
            "active_strict_slots": loc_strict,
            "active_phys_slots": loc_phys,
            "slot1_qty": round(s1_qty, 3),
            "slot2_qty": round(s2_qty, 3),
            "slot1_active": s1_active,
            "slot2_active": s2_active,
        })

    enriched_skus = []
    reorder_alerts = 0
    for tag, s in skus.items():
        d0_qty = float(s["burndown"]["0"]["qty"])
        rem_q = round(sku_qty[tag], 3)
        pct_left = round((rem_q / d0_qty * 100.0), 1) if d0_qty > 0 else 0.0
        is_alert = (rem_q <= 1e-6 or pct_left <= 25.0) and mode != "day0"
        if is_alert:
            reorder_alerts += 1
        enriched_skus.append({
            **s,
            "live_qty": rem_q,
            "live_units": sku_units[tag],
            "d0_qty": d0_qty,
            "pct_left": pct_left,
            "reorder_alert": is_alert,
        })

    slot_cap = meta["audit_baseline"]["slot_cap"]
    return {
        "mode": mode,
        "version": meta["version"],
        "live_connected": False,
        "live_error": None,
        "fetched_at": None,
        "admin_enabled": False,
        "summary": {
            "warehouses_count": len(locations),
            "slot_cap": slot_cap,
            "active_units": total_units,
            "total_pieces": round(total_pieces, 2),
            "active_mass_kg": round(total_mass, 2),
            "strict_slots_used": strict_used,
            "phys_slots_used": phys_used,
            "strict_spare_slots": slot_cap - strict_used,
            "freed_locations": freed_locs,
            "swl_breaches": swl_breaches,
            "reorder_alerts": reorder_alerts,
        },
        "meta": meta,
        "locations": enriched_locs,
        "skus": enriched_skus,
    }


def main() -> None:
    rack_app = os.path.join(ROOT_DIR, "rack-viz", "app")
    static_app = os.path.join(ROOT_DIR, "rack-viz-static", "app")
    versions_dir = os.path.join(rack_app, "versions")
    static_data = os.path.join(static_app, "data")
    os.makedirs(versions_dir, exist_ok=True)
    os.makedirs(static_data, exist_ok=True)

    manifest_items = []
    for ver in VERSIONS:
        master = build_master_for_version(ver)
        key = ver["key"]
        base = master["meta"]["audit_baseline"]

        vdir = os.path.join(versions_dir, key)
        os.makedirs(vdir, exist_ok=True)
        vmaster_path = os.path.join(vdir, "rack_master.json")
        with open(vmaster_path, "w", encoding="utf-8") as f:
            json.dump(master, f, separators=(",", ":"))

        sdir = os.path.join(static_data, key)
        os.makedirs(sdir, exist_ok=True)
        for d in range(6):
            state = build_static_day_state(master, d)
            with open(os.path.join(sdir, f"day{d}.json"), "w", encoding="utf-8") as f:
                json.dump(state, f, separators=(",", ":"))
            if ver["is_latest"]:
                with open(os.path.join(static_data, f"day{d}.json"), "w", encoding="utf-8") as f:
                    json.dump(state, f, separators=(",", ":"))

        if ver["is_latest"]:
            shutil.copyfile(vmaster_path, os.path.join(rack_app, "rack_master.json"))
            shutil.copyfile(vmaster_path, os.path.join(static_app, "rack_master.json"))

        manifest_items.append({
            "key": key,
            "label": ver["label"],
            "short_label": ver["short_label"],
            "subtitle_tag": ver["subtitle_tag"],
            "layout": ver["layout"],
            "live_supported": ver["live_supported"],
            "is_latest": ver["is_latest"],
            "locations": base["locations"],
            "slot_cap": base["slot_cap"],
            "strict_slots_used": base["strict_slots_used"],
            "phys_slots_used": base["phys_slots_used"],
            "strict_spare_slots": base["strict_spare_slots"],
            "units": base["units"],
            "mass_kg": base["mass_kg"],
        })
        print(f"[{key}] built rack_master + 6 static day JSONs: {base['locations']} lvls, {base['slot_cap']} cap, {base['strict_slots_used']} strict, {base['phys_slots_used']} phys, {base['units']}u, {base['mass_kg']}kg")

    manifest = {
        "default": next(v["key"] for v in VERSIONS if v["is_latest"]),
        "versions": manifest_items,
    }
    for out_p in (os.path.join(rack_app, "versions.json"), os.path.join(static_data, "versions.json")):
        with open(out_p, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2)
    print(f"Wrote version manifests to {rack_app}/versions.json and {static_data}/versions.json")


if __name__ == "__main__":
    main()
