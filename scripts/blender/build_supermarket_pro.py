import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

OUTPUT_WORLDS_DIR = os.path.join(os.path.dirname(os.path.dirname(SCRIPT_DIR)), "assets", "models", "worlds")

from core import (
    reset_scene,
    add_bounds_anchor,
    get_material,
    mat_warm_wood,
    mat_dark_walnut,
    mat_light_oak,
    mat_steel,
    mat_dark_steel,
    mat_chrome,
    mat_gold,
    mat_glass,
    mat_tinted_glass,
    mat_porcelain,
    mat_linen_white,
    mat_plaster_warm,
    mat_commercial_tile,
    mat_velvet_red,
    mat_screen,
    create_box,
    create_cylinder,
    create_cone,
    create_sphere,
    create_torus,
    create_lathe_profile,
    create_curved_tube,
    create_recessed_box,
    create_soft_cushion,
    create_appliance_chassis,
    join_as_named_object,
    place_on_surface,
    build_isometric_room,
    build_potted_plant,
    export_glb,
)


def _gable_milk_carton(prefix, offset=(0, 0, 0), accent_color=(0.14, 0.46, 0.80, 1.0)):
    """Compact low-poly pitched gable-top milk carton."""
    ox, oy, oz = offset
    mat_white = mat_porcelain()
    mat_acc = get_material(f"MilkAcc_{int(accent_color[0]*100)}_{int(accent_color[1]*100)}_{int(accent_color[2]*100)}",
                           accent_color, roughness=0.35)
    body = create_box(f"{prefix}_b", (ox, oy, oz + 0.088), (0.070, 0.070, 0.174), mat_white, bevel=0.002, segments=1)
    band = create_box(f"{prefix}_bn", (ox, oy, oz + 0.088), (0.072, 0.072, 0.068), mat_acc, bevel=0.0, segments=1)
    roof_l = create_box(f"{prefix}_rl", (ox, oy - 0.017, oz + 0.194), (0.068, 0.044, 0.008), mat_acc,
                        rotation=(math.radians(48), 0, 0), bevel=0.0, segments=1)
    roof_r = create_box(f"{prefix}_rr", (ox, oy + 0.017, oz + 0.194), (0.068, 0.044, 0.008), mat_acc,
                        rotation=(math.radians(-48), 0, 0), bevel=0.0, segments=1)
    fin = create_box(f"{prefix}_fn", (ox, oy, oz + 0.214), (0.068, 0.006, 0.018), mat_white, bevel=0.0, segments=1)
    cap = create_cylinder(f"{prefix}_cp", (ox, oy - 0.020, oz + 0.200), 0.010, 0.010, mat_acc,
                          vertices=10, bevel=0.0, rotation=(math.radians(42), 0, 0))
    return [body, band, roof_l, roof_r, fin, cap]


def _produce_crate(prefix, cx, cy, z=0.0, tilt_axis='Y', tilt_deg=15.0, stand_h=0.68):
    """Builds an artisanal oak produce stand + dark walnut tilted bin."""
    parts = [
        create_box(f"{prefix}_bs", (cx, cy, z + stand_h * 0.5), (0.86, 1.16, stand_h), mat_warm_wood(), bevel=0.008, segments=1),
        create_box(f"{prefix}_tr", (cx, cy, z + stand_h + 0.06), (0.82, 1.12, 0.15), mat_dark_walnut(),
                   rotation=(math.radians(tilt_deg) if tilt_axis == 'X' else 0.0,
                             math.radians(tilt_deg) if tilt_axis == 'Y' else 0.0, 0.0),
                   bevel=0.006, segments=1),
    ]
    return parts


def _build_cereal_group(prefix, count, base_y_span=1.6, facing_x=1.0):
    parts = []
    palettes = [
        ("Cereal_Honey", (0.92, 0.68, 0.12, 1.0)),
        ("Cereal_Cocoa", (0.36, 0.18, 0.10, 1.0)),
        ("Cereal_Berry", (0.18, 0.44, 0.78, 1.0)),
        ("Cereal_Apple", (0.20, 0.58, 0.24, 1.0)),
        ("Cereal_Cinn", (0.80, 0.26, 0.14, 1.0)),
    ]
    step = base_y_span / max(1, count)
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * step
        cname, col = palettes[i % len(palettes)]
        m = get_material(cname, col, roughness=0.40)
        parts.append(create_box(f"{prefix}_b_{i}", (0, oy, 0.145), (0.078, 0.17, 0.285), m, bevel=0.003, segments=1))
        parts.append(create_box(f"{prefix}_t_{i}", (0, oy, 0.289), (0.072, 0.164, 0.006), mat_porcelain(), bevel=0.0, segments=1))
        parts.append(create_cylinder(f"{prefix}_bw_{i}", (0.041 * facing_x, oy, 0.105), 0.044, 0.004,
                                     mat_porcelain(), vertices=12, bevel=0.0, rotation=(0, math.radians(90), 0)))
        parts.append(create_box(f"{prefix}_st_{i}", (0.041 * facing_x, oy, 0.225), (0.004, 0.13, 0.038),
                                mat_gold(), bevel=0.0, segments=1))
    return parts


def _build_cookies_group(prefix, count, facing_x=1.0):
    parts = []
    cols = [
        ("Cookie_Blue", (0.14, 0.34, 0.68, 1.0)),
        ("Cookie_Red", (0.76, 0.14, 0.16, 1.0)),
        ("Cookie_Gold", (0.86, 0.56, 0.14, 1.0)),
    ]
    mat_choc = get_material("Cookie_Choc_Dot", (0.28, 0.15, 0.08, 1.0), roughness=0.6)
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.19
        cname, col = cols[i % len(cols)]
        m = get_material(cname, col, roughness=0.38)
        if i % 2 == 0:
            parts.append(create_box(f"{prefix}_bx_{i}", (0, oy, 0.095), (0.09, 0.16, 0.185), m, bevel=0.004, segments=1))
            parts.append(create_cylinder(f"{prefix}_ck_{i}", (0.047 * facing_x, oy, 0.095), 0.036, 0.005,
                                         mat_choc, vertices=10, bevel=0.0, rotation=(0, math.radians(90), 0)))
        else:
            # Cylindrical biscuit sleeve lying horizontally
            parts.append(create_cylinder(f"{prefix}_sl_{i}", (0, oy, 0.044), 0.042, 0.18, m,
                                         vertices=12, bevel=0.002, rotation=(0, math.radians(90), 0)))
            parts.append(create_cylinder(f"{prefix}_sl2_{i}", (0, oy, 0.128), 0.042, 0.18, m,
                                         vertices=12, bevel=0.002, rotation=(0, math.radians(90), 0)))
    return parts


def _build_chips_group(prefix, count, facing_x=1.0):
    parts = []
    cols = [
        ("Chips_ClassicRed", (0.82, 0.12, 0.12, 1.0)),
        ("Chips_SaltyBlue", (0.14, 0.44, 0.84, 1.0)),
        ("Chips_LimeGreen", (0.18, 0.62, 0.24, 1.0)),
        ("Chips_Cheddar", (0.94, 0.50, 0.08, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.22
        cname, col = cols[i % len(cols)]
        m = get_material(cname, col, roughness=0.30, coat_weight=0.35)
        # Stylized low-poly pillow snack bag + crimped seals + gold medallion
        bag = create_box(f"{prefix}_bg_{i}", (0, oy, 0.14), (0.088, 0.175, 0.235), m,
                         rotation=(0, math.radians(-10 * facing_x), 0), bevel=0.022, segments=1)
        top_s = create_box(f"{prefix}_ts_{i}", (-0.018 * facing_x, oy, 0.265), (0.008, 0.172, 0.022), m, bevel=0.0, segments=1)
        bot_s = create_box(f"{prefix}_bs_{i}", (0.018 * facing_x, oy, 0.016), (0.008, 0.172, 0.022), m, bevel=0.0, segments=1)
        badge = create_cylinder(f"{prefix}_bd_{i}", (0.048 * facing_x, oy, 0.155), 0.040, 0.005,
                                mat_gold(), vertices=10, bevel=0.0, rotation=(0, math.radians(90), 0))
        parts.extend([bag, top_s, bot_s, badge])
    return parts


def _build_pasta_group(prefix, count, facing_x=1.0):
    parts = []
    mat_pb = get_material("Pasta_Box_Navy", (0.09, 0.22, 0.54, 1.0), roughness=0.40)
    mat_pr = get_material("Pasta_Box_Crimson", (0.68, 0.14, 0.14, 1.0), roughness=0.40)
    mat_pg = get_material("Pasta_Box_Emerald", (0.14, 0.48, 0.26, 1.0), roughness=0.40)
    mat_spag = get_material("Pasta_Golden_Wheat", (0.94, 0.78, 0.34, 1.0), roughness=0.48)
    box_mats = [mat_pb, mat_pr, mat_pg]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.16
        m = box_mats[i % len(box_mats)]
        parts.append(create_box(f"{prefix}_bx_{i}", (0, oy, 0.145), (0.068, 0.125, 0.285), m, bevel=0.003, segments=1))
        # Clear window showing golden pasta inside
        parts.append(create_box(f"{prefix}_wn_{i}", (0.036 * facing_x, oy, 0.135), (0.004, 0.072, 0.13), mat_spag, bevel=0.0, segments=1))
    return parts


def _build_rice_group(prefix, count):
    parts = []
    mat_sack = get_material("Rice_Linen_Bag", (0.93, 0.90, 0.82, 1.0), roughness=0.68)
    mat_band1 = get_material("Rice_Label_Blue", (0.14, 0.42, 0.76, 1.0), roughness=0.42)
    mat_band2 = get_material("Rice_Label_Green", (0.16, 0.54, 0.28, 1.0), roughness=0.42)
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.26
        parts.append(create_box(f"{prefix}_b1_{i}", (0, oy, 0.05), (0.18, 0.22, 0.092), mat_sack, bevel=0.018, segments=1))
        parts.append(create_box(f"{prefix}_l1_{i}", (0.090, oy, 0.052), (0.006, 0.12, 0.048),
                                mat_band1 if i % 2 == 0 else mat_band2, bevel=0.0, segments=1))
        parts.append(create_box(f"{prefix}_b2_{i}", (0, oy, 0.14), (0.17, 0.21, 0.088), mat_sack, bevel=0.018, segments=1))
        parts.append(create_box(f"{prefix}_l2_{i}", (0.085, oy, 0.142), (0.006, 0.12, 0.045),
                                mat_band2 if i % 2 == 0 else mat_band1, bevel=0.0, segments=1))
    return parts


def _build_beans_group(prefix, count, facing_x=1.0):
    parts = []
    mat_blk = get_material("Beans_Black_Bag", (0.14, 0.12, 0.14, 1.0), roughness=0.42)
    mat_red = get_material("Beans_Kidney_Bag", (0.56, 0.14, 0.14, 1.0), roughness=0.42)
    mat_pnt = get_material("Beans_Pinto_Bag", (0.66, 0.46, 0.28, 1.0), roughness=0.48)
    bmats = [mat_blk, mat_red, mat_pnt]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.19
        m = bmats[i % len(bmats)]
        parts.append(create_box(f"{prefix}_bn_{i}", (0, oy, 0.11), (0.082, 0.145, 0.21), m, bevel=0.016, segments=1))
        parts.append(create_box(f"{prefix}_lb_{i}", (0.043 * facing_x, oy, 0.115), (0.004, 0.105, 0.075),
                                mat_linen_white(), bevel=0.0, segments=1))
    return parts


def _build_soup_cans_group(prefix, cols=4):
    parts = []
    mat_red = get_material("Soup_Label_Red", (0.78, 0.10, 0.10, 1.0), roughness=0.35)
    mat_gold_lbl = get_material("Soup_Label_Cream", (0.94, 0.90, 0.78, 1.0), roughness=0.38)
    for row in range(2):
        cz = row * 0.122
        for i in range(cols):
            oy = (i - (cols - 1) * 0.5) * 0.125
            parts.append(create_cylinder(f"{prefix}_c_{row}_{i}", (0, oy, cz + 0.06), 0.044, 0.12,
                                         mat_steel(), vertices=12, bevel=0.0))
            parts.append(create_cylinder(f"{prefix}_r_{row}_{i}", (0, oy, cz + 0.082), 0.045, 0.052,
                                         mat_red, vertices=12, bevel=0.0))
            parts.append(create_cylinder(f"{prefix}_w_{row}_{i}", (0, oy, cz + 0.036), 0.045, 0.042,
                                         mat_gold_lbl, vertices=12, bevel=0.0))
    return parts


def _build_coffee_group(prefix, count, facing_x=1.0):
    parts = []
    mat_roast = get_material("Coffee_Roast_Brown", (0.24, 0.12, 0.07, 1.0), roughness=0.45)
    mat_bag = get_material("Coffee_Bag_Burgundy", (0.44, 0.09, 0.11, 1.0), roughness=0.48)
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.17
        if i % 2 == 0:
            # Ground coffee brick bag
            parts.append(create_box(f"{prefix}_bg_{i}", (0, oy, 0.11), (0.085, 0.12, 0.215), mat_bag, bevel=0.008, segments=1))
            parts.append(create_box(f"{prefix}_lb_{i}", (0.044 * facing_x, oy, 0.12), (0.004, 0.09, 0.08), mat_gold(), bevel=0.0, segments=1))
        else:
            # Instant glass coffee jar with gold cap
            parts.append(create_cylinder(f"{prefix}_jr_{i}", (0, oy, 0.09), 0.046, 0.175, mat_roast, vertices=14, bevel=0.003))
            parts.append(create_cylinder(f"{prefix}_jl_{i}", (0, oy, 0.095), 0.047, 0.075, mat_linen_white(), vertices=14, bevel=0.0))
            parts.append(create_cylinder(f"{prefix}_jc_{i}", (0, oy, 0.188), 0.044, 0.024, mat_gold(), vertices=14, bevel=0.002))
    return parts


def _build_jam_group(prefix, count):
    parts = []
    jcols = [
        ("Jam_Strawberry", (0.68, 0.08, 0.12, 1.0)),
        ("Jam_Apricot", (0.90, 0.50, 0.08, 1.0)),
        ("Jam_Blackberry", (0.28, 0.08, 0.34, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.145
        jn, col = jcols[i % len(jcols)]
        m = get_material(jn, col, roughness=0.18, coat_weight=0.55)
        parts.append(create_cylinder(f"{prefix}_j_{i}", (0, oy, 0.065), 0.042, 0.125, m, vertices=12, bevel=0.004))
        parts.append(create_cylinder(f"{prefix}_l_{i}", (0, oy, 0.068), 0.043, 0.052, mat_linen_white(), vertices=12, bevel=0.0))
        parts.append(create_cylinder(f"{prefix}_c_{i}", (0, oy, 0.136), 0.044, 0.018, mat_velvet_red() if i % 2 == 0 else mat_gold(),
                                     vertices=12, bevel=0.002))
    return parts


def _build_soda_group(prefix, count):
    parts = []
    scols = [
        ("Soda_Cola_Red", (0.78, 0.08, 0.09, 1.0)),
        ("Soda_Orange", (0.94, 0.44, 0.05, 1.0)),
        ("Soda_LemonLime", (0.14, 0.62, 0.24, 1.0)),
        ("Soda_BlueBerry", (0.12, 0.42, 0.84, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.13
        sn, col = scols[i % len(scols)]
        m = get_material(sn, col, roughness=0.22, metallic=0.30)
        if i % 3 == 0:
            # 2-liter soda bottle
            parts.append(create_cylinder(f"{prefix}_sb_{i}", (0, oy, 0.11), 0.046, 0.21, m, vertices=12, bevel=0.004))
            parts.append(create_cone(f"{prefix}_sn_{i}", (0, oy, 0.235), 0.045, 0.016, 0.055, m, vertices=12, bevel=0.0))
            parts.append(create_cylinder(f"{prefix}_sc_{i}", (0, oy, 0.270), 0.017, 0.020, mat_porcelain(), vertices=10, bevel=0.0))
        else:
            # Double-stacked soda cans
            for r in range(2):
                cz = r * 0.118
                parts.append(create_cylinder(f"{prefix}_cn_{i}_{r}", (0, oy, cz + 0.058), 0.032, 0.115, m, vertices=12, bevel=0.002))
                parts.append(create_cylinder(f"{prefix}_ct_{i}_{r}", (0, oy, cz + 0.117), 0.030, 0.004, mat_chrome(), vertices=12, bevel=0.0))
    return parts


def _build_juice_group(prefix, count, facing_x=1.0):
    parts = []
    jcols = [
        ("Juice_Orange", (0.96, 0.52, 0.06, 1.0)),
        ("Juice_Apple", (0.48, 0.72, 0.14, 1.0)),
        ("Juice_Cranberry", (0.68, 0.10, 0.22, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.145
        jn, col = jcols[i % len(jcols)]
        m = get_material(jn, col, roughness=0.28, coat_weight=0.35)
        parts.append(create_box(f"{prefix}_bx_{i}", (0, oy, 0.115), (0.072, 0.072, 0.225), m, bevel=0.003, segments=1))
        parts.append(create_box(f"{prefix}_lb_{i}", (0.038 * facing_x, oy, 0.125), (0.004, 0.056, 0.09), mat_linen_white(), bevel=0.0, segments=1))
        parts.append(create_cylinder(f"{prefix}_cp_{i}", (0, oy, 0.236), 0.014, 0.016, mat_porcelain(), vertices=10, bevel=0.0))
    return parts


def _build_detergent_group(prefix, count):
    parts = []
    dcols = [
        ("Detergent_Orange", (0.94, 0.36, 0.06, 1.0)),
        ("Detergent_Blue", (0.12, 0.42, 0.86, 1.0)),
        ("Detergent_Green", (0.14, 0.58, 0.36, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.26
        dn, col = dcols[i % len(dcols)]
        m = get_material(dn, col, roughness=0.30, coat_weight=0.30)
        parts.append(create_box(f"{prefix}_bd_{i}", (0, oy, 0.14), (0.13, 0.18, 0.27), m, bevel=0.015, segments=1))
        # Iconic side jug handle & measuring cap
        parts.append(create_box(f"{prefix}_hn_{i}", (0, oy + 0.10, 0.17), (0.04, 0.045, 0.14), m, bevel=0.006, segments=1))
        parts.append(create_cylinder(f"{prefix}_cp_{i}", (0, oy - 0.04, 0.295), 0.030, 0.048,
                                     mat_porcelain() if i % 2 == 0 else mat_gold(), vertices=12, bevel=0.003))
        parts.append(create_box(f"{prefix}_lb_{i}", (0.067, oy, 0.145), (0.004, 0.11, 0.12), mat_linen_white(), bevel=0.0, segments=1))
    return parts


def _build_toilet_paper_group(prefix, packs=3):
    parts = []
    mat_tp = get_material("Toilet_Paper_SoftWhite", (0.96, 0.96, 0.95, 1.0), roughness=0.82)
    mat_band1 = get_material("TP_Wrap_Sky", (0.28, 0.68, 0.92, 1.0), roughness=0.38)
    mat_band2 = get_material("TP_Wrap_Coral", (0.90, 0.42, 0.46, 1.0), roughness=0.38)
    mat_core = get_material("TP_Cardboard", (0.62, 0.48, 0.32, 1.0), roughness=0.85)
    for pi in range(packs):
        oy_base = (pi - (packs - 1) * 0.5) * 0.52
        bmat = mat_band1 if pi % 2 == 0 else mat_band2
        for rx in (-0.065, 0.065):
            for ry in (-0.13, 0.0, 0.13):
                for rz in (0.065, 0.195):
                    parts.append(create_cylinder(f"{prefix}_r_{pi}_{rx}_{ry}_{rz}",
                                                 (rx, oy_base + ry, rz), 0.060, 0.122, mat_tp, vertices=10, bevel=0.0))
                    if rz > 0.15:
                        parts.append(create_cylinder(f"{prefix}_c_{pi}_{rx}_{ry}",
                                                     (rx, oy_base + ry, rz + 0.062), 0.020, 0.004, mat_core, vertices=8, bevel=0.0))
        parts.append(create_box(f"{prefix}_wr_{pi}", (0.128, oy_base, 0.13), (0.006, 0.38, 0.10), bmat, bevel=0.0, segments=1))
        parts.append(create_box(f"{prefix}_wr2_{pi}", (-0.128, oy_base, 0.13), (0.006, 0.38, 0.10), bmat, bevel=0.0, segments=1))
    return parts


def _build_shampoo_group(prefix, count):
    parts = []
    cols = [
        ("Shampoo_Teal", (0.14, 0.58, 0.58, 1.0)),
        ("Shampoo_Coral", (0.86, 0.40, 0.42, 1.0)),
        ("Shampoo_Lav", (0.50, 0.38, 0.76, 1.0)),
        ("Shampoo_Botan", (0.18, 0.48, 0.30, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.13
        sn, col = cols[i % len(cols)]
        m = get_material(sn, col, roughness=0.28, coat_weight=0.35)
        parts.append(create_cylinder(f"{prefix}_b_{i}", (0, oy, 0.10), 0.036, 0.195, m,
                                     vertices=10, bevel=0.0, scale=(0.82, 1.22, 1.0)))
        parts.append(create_cylinder(f"{prefix}_c_{i}", (0, oy, 0.212), 0.018, 0.026, mat_gold(), vertices=8, bevel=0.0))
        parts.append(create_cylinder(f"{prefix}_l_{i}", (0, oy, 0.105), 0.037, 0.075, mat_linen_white(),
                                     vertices=10, bevel=0.0, scale=(0.83, 1.23, 1.0)))
    return parts


def _build_soap_group(prefix, count):
    parts = []
    cols = [
        ("Soap_Mint", (0.34, 0.74, 0.62, 1.0)),
        ("Soap_Rose", (0.88, 0.54, 0.62, 1.0)),
        ("Soap_Cream", (0.94, 0.90, 0.78, 1.0)),
    ]
    for i in range(count):
        oy = (i - (count - 1) * 0.5) * 0.13
        sn, col = cols[i % len(cols)]
        m = get_material(sn, col, roughness=0.38)
        if i % 2 == 0:
            # Stacked soap boxes
            parts.append(create_box(f"{prefix}_b1_{i}", (0, oy, 0.032), (0.095, 0.105, 0.062), m, bevel=0.004, segments=1))
            parts.append(create_box(f"{prefix}_b2_{i}", (0, oy, 0.096), (0.095, 0.105, 0.062), m, bevel=0.004, segments=1))
        else:
            # Liquid hand soap pump bottle
            parts.append(create_cylinder(f"{prefix}_p_{i}", (0, oy, 0.072), 0.038, 0.14, m, vertices=12, bevel=0.004))
            parts.append(create_cylinder(f"{prefix}_pn_{i}", (0, oy, 0.16), 0.012, 0.04, mat_porcelain(), vertices=10, bevel=0.0))
            parts.append(create_box(f"{prefix}_ps_{i}", (0.018, oy, 0.178), (0.042, 0.012, 0.010), mat_porcelain(), bevel=0.002, segments=1))
    return parts


def build_supermarket_pro():
    reset_scene()
    print("Building Colossal Stocked Supermarket (40+ Clickable Everyday Groceries)...")
    add_bounds_anchor(radius_x=8.0, radius_y=7.0)

    # =========================================================================
    # 1. ARCHITECTURAL SHELL (Non-interactive Supermarket_Diorama + Window)
    # =========================================================================
    mkt_dio = build_isometric_room(
        "Supermarket",
        floor_size=(16.0, 14.0),
        floor_mat=mat_commercial_tile(),
        wall_mat=mat_plaster_warm("Market_Wall"),
        baseboard_mat=mat_dark_steel(),
        north_y=6.0,
        west_x=-7.0,
        wall_height=3.6,
        has_window=True,
        window_pos=(-1.8, 6.0, 2.75),
        window_size=(3.8, 1.05),
        floor_style='tiles',
        add_sconces=False,
        extract_props=True
    )
    mkt_env = [mkt_dio]
    mat_mkt_emerald = get_material("Market_Brand_Emerald", (0.07, 0.30, 0.18, 1.0), roughness=0.45)
    mat_mkt_amber = get_material("Market_Brand_Amber", (0.86, 0.54, 0.12, 1.0), roughness=0.38)
    mat_mkt_crimson = get_material("Market_Brand_Crimson", (0.68, 0.12, 0.12, 1.0), roughness=0.40)

    # Warm Wooden Acoustic Slat Feature Wall along North-East upper wall
    for sx in [1.4 + i * 0.28 for i in range(18)]:
        mkt_env.append(create_box(f"mk_slat_n_{sx:.1f}", (sx, 5.83, 2.95), (0.10, 0.04, 1.10), mat_warm_wood(), bevel=0.004, segments=1))

    # Produce Chalkboard Header Awning along West Wall (over 6 produce bins)
    mkt_env.append(create_box("mk_awn_w", (-6.42, 0.70, 2.25), (0.95, 8.60, 0.12), mat_mkt_emerald,
                              rotation=(0, math.radians(22), 0), bevel=0.010, segments=1))
    mkt_env.append(create_box("mk_awn_tr", (-5.98, 0.70, 2.08), (0.06, 8.62, 0.14), mat_mkt_amber, bevel=0.004, segments=1))

    # Hanging Modern Supermarket Department Signs over the 3 Gondola Aisles
    aisle_signs = [(-3.8, mat_mkt_emerald), (-0.8, mat_mkt_amber), (2.2, mat_mkt_crimson)]
    for ai, (ax, smat) in enumerate(aisle_signs):
        mkt_env.append(create_box(f"mk_sgn_{ai}", (ax, 1.2, 2.68), (0.14, 1.95, 0.42), smat, bevel=0.010, segments=1))
        mkt_env.append(create_box(f"mk_sgl_{ai}", (ax, 1.2, 2.45), (0.16, 1.80, 0.04),
                                  mat_screen((0.98, 0.94, 0.80, 1.0), 1.4, f"Market_SignGlow_{ai}"), bevel=0.0))
        for sy in (0.55, 1.85):
            mkt_env.append(create_cylinder(f"mk_srd_{ai}_{sy}", (ax, sy, 3.16), 0.012, 0.70, mat_dark_steel(), vertices=8))

    join_as_named_object(mkt_env, "Supermarket_Diorama")
    join_as_named_object(build_potted_plant("mk_plt1", -6.35, -6.15, z=0.0, style='olive', scale=1.0), "Indoor_Plant_1")
    join_as_named_object(build_potted_plant("mk_plt2", 7.10, 4.45, z=0.0, style='fiddle', scale=1.0), "Indoor_Plant_2")

    # =========================================================================
    # 2. ZONE 1: PRODUCE SECTION (10 CLICKABLE FRUITS & VEGETABLES!)
    # =========================================================================
    mat_stem = get_material("Produce_Stem", (0.28, 0.18, 0.09, 1.0), roughness=0.75)
    mat_leaf = get_material("Produce_Leaf_Green", (0.14, 0.52, 0.18, 1.0), roughness=0.52)

    # 2.1 Apples (X=-6.25, Y=4.20) - Abundant heaped pyramid of crisp red & green apples!
    ap_parts = _produce_crate("ap", -6.25, 4.20)
    mat_ap_r = get_material("Fresh_Apple_Red", (0.78, 0.07, 0.09, 1.0), roughness=0.26, coat_weight=0.45)
    mat_ap_g = get_material("Fresh_Apple_Green", (0.30, 0.68, 0.14, 1.0), roughness=0.28, coat_weight=0.42)
    for r_i, fx in enumerate((-0.24, 0.0, 0.24)):
        for c_i, fy in enumerate((-0.38, -0.19, 0.0, 0.19, 0.38)):
            az = 0.85 - fx * 0.26 + ((r_i + c_i) % 2) * 0.025
            am = mat_ap_r if c_i < 3 else mat_ap_g
            ap_parts.append(create_sphere(f"ap_f_{r_i}_{c_i}", (-6.25 + fx, 4.20 + fy, az), 0.088, am, segments=10, rings=7))
            ap_parts.append(create_cylinder(f"ap_s_{r_i}_{c_i}", (-6.25 + fx, 4.20 + fy, az + 0.09), 0.008, 0.036, mat_stem, vertices=6, bevel=0.0))
    # Top mound layer
    for r_i, fx in enumerate((-0.12, 0.12)):
        for c_i, fy in enumerate((-0.28, -0.09, 0.10, 0.29)):
            az = 0.96 - fx * 0.26
            am = mat_ap_r if c_i < 2 else mat_ap_g
            ap_parts.append(create_sphere(f"ap_t_{r_i}_{c_i}", (-6.25 + fx, 4.20 + fy, az), 0.086, am, segments=10, rings=7))
            ap_parts.append(create_cylinder(f"ap_ts_{r_i}_{c_i}", (-6.25 + fx, 4.20 + fy, az + 0.088), 0.008, 0.035, mat_stem, vertices=6, bevel=0.0))
    join_as_named_object(ap_parts, "Apples")

    # 2.2 Oranges (X=-6.25, Y=2.80) - Heaped bright navel oranges!
    or_parts = _produce_crate("or", -6.25, 2.80)
    mat_org = get_material("Fresh_Orange_Bright", (0.96, 0.42, 0.04, 1.0), roughness=0.36, coat_weight=0.28)
    for r_i, fx in enumerate((-0.24, 0.0, 0.24)):
        for c_i, fy in enumerate((-0.38, -0.19, 0.0, 0.19, 0.38)):
            oz = 0.85 - fx * 0.26 + ((r_i + c_i) % 2) * 0.025
            or_parts.append(create_sphere(f"or_f_{r_i}_{c_i}", (-6.25 + fx, 2.80 + fy, oz), 0.090, mat_org, segments=10, rings=7))
    for r_i, fx in enumerate((-0.12, 0.12)):
        for c_i, fy in enumerate((-0.28, -0.09, 0.10, 0.29)):
            oz = 0.96 - fx * 0.26
            or_parts.append(create_sphere(f"or_t_{r_i}_{c_i}", (-6.25 + fx, 2.80 + fy, oz), 0.088, mat_org, segments=10, rings=7))
    join_as_named_object(or_parts, "Oranges")

    # 2.3 Bananas (X=-6.25, Y=1.40) - Sculpted curved yellow bunches!
    bn_parts = _produce_crate("bn", -6.25, 1.40)
    mat_ban = get_material("Fresh_Banana_Yellow", (0.96, 0.82, 0.12, 1.0), roughness=0.36)
    for bi, (bx_o, by_o) in enumerate([(-0.14, -0.34), (-0.14, 0.0), (-0.14, 0.34), (0.14, -0.34), (0.14, 0.0), (0.14, 0.34)]):
        bz = 0.85 - bx_o * 0.26
        for fi in (-0.05, 0.0, 0.05):
            pts = [
                (-6.25 + bx_o - 0.10, 1.40 + by_o + fi, bz + 0.05),
                (-6.25 + bx_o,        1.40 + by_o + fi, bz + 0.09),
                (-6.25 + bx_o + 0.10, 1.40 + by_o + fi, bz + 0.02),
            ]
            bn_parts.append(create_curved_tube(f"bn_t_{bi}_{fi}", pts, radius=0.024, material=mat_ban, bevel_res=2))
        bn_parts.append(create_box(f"bn_st_{bi}", (-6.25 + bx_o - 0.11, 1.40 + by_o, bz + 0.05),
                                   (0.024, 0.10, 0.024), mat_stem, bevel=0.0, segments=1))
    join_as_named_object(bn_parts, "Bananas")

    # 2.4 Tomatoes (X=-6.25, Y=0.00) - Heaped juicy crimson tomatoes!
    tm_parts = _produce_crate("tm", -6.25, 0.00)
    mat_tom = get_material("Fresh_Tomato_Crimson", (0.88, 0.10, 0.07, 1.0), roughness=0.20, coat_weight=0.50)
    for r_i, fx in enumerate((-0.24, 0.0, 0.24)):
        for c_i, fy in enumerate((-0.38, -0.19, 0.0, 0.19, 0.38)):
            tz = 0.84 - fx * 0.26 + ((r_i + c_i) % 2) * 0.025
            tm_parts.append(create_sphere(f"tm_f_{r_i}_{c_i}", (-6.25 + fx, 0.00 + fy, tz), 0.085,
                                          mat_tom, segments=10, rings=7, scale=(1.0, 1.0, 0.84)))
            tm_parts.append(create_cylinder(f"tm_c_{r_i}_{c_i}", (-6.25 + fx, 0.00 + fy, tz + 0.070),
                                            0.028, 0.010, mat_leaf, vertices=6, bevel=0.0))
    for r_i, fx in enumerate((-0.12, 0.12)):
        for c_i, fy in enumerate((-0.28, -0.09, 0.10, 0.29)):
            tz = 0.95 - fx * 0.26
            tm_parts.append(create_sphere(f"tm_t_{r_i}_{c_i}", (-6.25 + fx, 0.00 + fy, tz), 0.082,
                                          mat_tom, segments=10, rings=7, scale=(1.0, 1.0, 0.84)))
            tm_parts.append(create_cylinder(f"tm_tc_{r_i}_{c_i}", (-6.25 + fx, 0.00 + fy, tz + 0.068),
                                            0.026, 0.010, mat_leaf, vertices=6, bevel=0.0))
    join_as_named_object(tm_parts, "Tomatoes")

    # 2.5 Lettuce (X=-6.25, Y=-1.40) - Lush layered ruffled lettuce heads
    lt_parts = _produce_crate("lt", -6.25, -1.40)
    mat_let1 = get_material("Fresh_Lettuce_Bright", (0.28, 0.66, 0.18, 1.0), roughness=0.52)
    mat_let2 = get_material("Fresh_Lettuce_Lime", (0.46, 0.78, 0.24, 1.0), roughness=0.50)
    for r_i, fx in enumerate((-0.18, 0.18)):
        for c_i, fy in enumerate((-0.36, 0.0, 0.36)):
            lz = 0.88 - fx * 0.26
            lt_parts.append(create_sphere(f"lt_h_{r_i}_{c_i}", (-6.25 + fx, -1.40 + fy, lz), 0.135,
                                          mat_let1, segments=10, rings=7, scale=(1.05, 1.05, 0.86)))
            for li in range(3):
                ang = li * 2.09
                lt_parts.append(create_sphere(f"lt_lf_{r_i}_{c_i}_{li}",
                                              (-6.25 + fx + 0.07 * math.cos(ang), -1.40 + fy + 0.07 * math.sin(ang), lz + 0.04),
                                              0.085, mat_let2, segments=8, rings=6, scale=(1.2, 0.9, 0.75)))
    join_as_named_object(lt_parts, "Lettuce")

    # 2.6 Carrots (X=-6.25, Y=-2.80) - Tapered orange carrots with leafy green tops
    cr_parts = _produce_crate("cr", -6.25, -2.80)
    mat_car = get_material("Fresh_Carrot_Orange", (0.94, 0.34, 0.05, 1.0), roughness=0.45)
    for r_i, fx in enumerate((-0.18, 0.16)):
        for c_i, fy in enumerate((-0.40, -0.24, -0.08, 0.08, 0.24, 0.40)):
            cz = 0.83 - fx * 0.26
            cr_parts.append(create_cone(f"cr_b_{r_i}_{c_i}", (-6.25 + fx, -2.80 + fy, cz), 0.032, 0.006, 0.22,
                                        mat_car, vertices=10, bevel=0.0, rotation=(0, math.radians(102), 0)))
            cr_parts.append(create_sphere(f"cr_t_{r_i}_{c_i}", (-6.25 + fx - 0.12, -2.80 + fy, cz + 0.03),
                                          0.045, mat_leaf, segments=8, rings=6, scale=(1.4, 0.8, 0.8)))
    join_as_named_object(cr_parts, "Carrots")

    # --- SOUTH-WEST LOW PRODUCE ISLAND (4 crates at Y = -5.15, facing South-East camera!) ---
    def _island_bin(prefix, bx, by):
        return [
            create_box(f"{prefix}_bs", (bx, by, 0.30), (1.16, 0.92, 0.60), mat_warm_wood(), bevel=0.008, segments=1),
            create_box(f"{prefix}_tr", (bx, by, 0.66), (1.12, 0.88, 0.14), mat_dark_walnut(),
                       rotation=(math.radians(10), 0, 0), bevel=0.006, segments=1),
        ]

    # 2.7 Watermelons (X=-5.25, Y=-5.15) - Big striped ovals + juicy halved red wedge!
    wm_parts = _island_bin("wm", -5.25, -5.15)
    mat_wm_g = get_material("Fresh_Watermelon_Green", (0.10, 0.38, 0.14, 1.0), roughness=0.30, coat_weight=0.35)
    mat_wm_s = get_material("Fresh_Watermelon_Stripe", (0.28, 0.58, 0.20, 1.0), roughness=0.32)
    mat_wm_r = get_material("Fresh_Watermelon_Red", (0.86, 0.14, 0.20, 1.0), roughness=0.36)
    for wi, (wx, wy, wz) in enumerate([(-0.30, 0.14, 0.80), (0.28, 0.14, 0.80), (-0.28, -0.18, 0.77)]):
        wm_parts.append(create_sphere(f"wm_b_{wi}", (-5.25 + wx, -5.15 + wy, wz), 0.165, mat_wm_g,
                                      segments=12, rings=8, scale=(1.32, 0.92, 0.92)))
        wm_parts.append(create_torus(f"wm_st_{wi}", (-5.25 + wx, -5.15 + wy, wz), 0.152, 0.018, mat_wm_s,
                                     major_segments=14, minor_segments=6, rotation=(0, math.radians(90), 0)))
    # Iconic bright red watermelon half showing red flesh on the front-right corner!
    wm_parts.append(create_cylinder("wm_half_rind", (-4.96, -5.34, 0.78), 0.165, 0.055, mat_wm_g,
                                    vertices=14, bevel=0.004, rotation=(math.radians(28), 0, 0)))
    wm_parts.append(create_cylinder("wm_half_red", (-4.96, -5.34, 0.81), 0.142, 0.025, mat_wm_r,
                                    vertices=14, bevel=0.002, rotation=(math.radians(28), 0, 0)))
    join_as_named_object(wm_parts, "Watermelons")

    # 2.8 Potatoes (X=-3.95, Y=-5.15) - Abundant russet potato mound
    pt_parts = _island_bin("pt", -3.95, -5.15)
    mat_pot = get_material("Fresh_Potato_Russet", (0.64, 0.46, 0.26, 1.0), roughness=0.78)
    for r_i, px in enumerate((-0.36, -0.18, 0.0, 0.18, 0.36)):
        for c_i, py in enumerate((-0.24, 0.0, 0.24)):
            pz = 0.76 + py * 0.16 + ((r_i + c_i) % 2) * 0.03
            pt_parts.append(create_sphere(f"pt_f_{r_i}_{c_i}", (-3.95 + px, -5.15 + py, pz), 0.082,
                                          mat_pot, segments=10, rings=6, scale=(1.28, 0.90, 0.78)))
    for r_i, px in enumerate((-0.24, -0.06, 0.12, 0.28)):
        for c_i, py in enumerate((-0.10, 0.12)):
            pz = 0.86 + py * 0.16
            pt_parts.append(create_sphere(f"pt_t_{r_i}_{c_i}", (-3.95 + px, -5.15 + py, pz), 0.078,
                                          mat_pot, segments=10, rings=6, scale=(1.25, 0.88, 0.76)))
    join_as_named_object(pt_parts, "Potatoes")

    # 2.9 Avocados (X=-2.65, Y=-5.15) - Heaped dark pear-shaped avocados + 3 bright halved ones with brown pit!
    av_parts = _island_bin("av", -2.65, -5.15)
    mat_av_sk = get_material("Fresh_Avocado_Skin", (0.12, 0.24, 0.10, 1.0), roughness=0.58)
    mat_av_fl = get_material("Fresh_Avocado_Flesh", (0.64, 0.78, 0.24, 1.0), roughness=0.45)
    mat_av_pt = get_material("Fresh_Avocado_Pit", (0.36, 0.19, 0.09, 1.0), roughness=0.35, coat_weight=0.3)
    for r_i, ax in enumerate((-0.34, -0.12, 0.12, 0.34)):
        for c_i, ay in enumerate((-0.22, 0.02, 0.24)):
            az = 0.76 + ay * 0.16
            av_parts.append(create_sphere(f"av_w_{r_i}_{c_i}", (-2.65 + ax, -5.15 + ay, az), 0.074,
                                          mat_av_sk, segments=10, rings=7, scale=(0.86, 1.25, 0.86)))
    for r_i, ax in enumerate((-0.22, 0.0, 0.22)):
        az = 0.87
        av_parts.append(create_sphere(f"av_hf_{r_i}", (-2.65 + ax, -5.15 - 0.06, az), 0.076,
                                      mat_av_fl, segments=10, rings=6, scale=(0.88, 1.25, 0.45)))
        av_parts.append(create_sphere(f"av_pt_{r_i}", (-2.65 + ax, -5.15 - 0.06, az + 0.032), 0.035,
                                      mat_av_pt, segments=8, rings=6))
    join_as_named_object(av_parts, "Avocados")

    # 2.10 Grapes (X=-1.35, Y=-5.15) - Lush purple & green berry clusters!
    gr_parts = _island_bin("gr", -1.35, -5.15)
    mat_gr_p = get_material("Fresh_Grape_Purple", (0.32, 0.09, 0.38, 1.0), roughness=0.25, coat_weight=0.40)
    mat_gr_g = get_material("Fresh_Grape_Green", (0.50, 0.76, 0.20, 1.0), roughness=0.25, coat_weight=0.40)
    for gi, (gx, gy, gm) in enumerate([
        (-0.32, 0.16, mat_gr_p), (0.0, 0.16, mat_gr_g), (0.32, 0.16, mat_gr_p),
        (-0.32, -0.18, mat_gr_g), (0.0, -0.18, mat_gr_p), (0.32, -0.18, mat_gr_g),
    ]):
        gz = 0.77 + gy * 0.16
        # Cluster of 7 berries per bunch
        for bi, (ox, oy, oz) in enumerate([
            (0, 0, 0.03), (-0.05, 0.04, 0.01), (0.05, 0.04, 0.01),
            (-0.04, -0.04, 0.0), (0.04, -0.04, 0.0), (0.0, 0.08, 0.02), (0.0, -0.09, -0.01)
        ]):
            gr_parts.append(create_sphere(f"gr_b_{gi}_{bi}", (-1.35 + gx + ox, -5.15 + gy + oy, gz + oz),
                                          0.034, gm, segments=8, rings=6))
        gr_parts.append(create_cylinder(f"gr_st_{gi}", (-1.35 + gx, -5.15 + gy + 0.10, gz + 0.05),
                                        0.008, 0.05, mat_stem, vertices=6, bevel=0.0))
    join_as_named_object(gr_parts, "Grapes")

    # =========================================================================
    # 3. ZONE 2: REFRIGERATORS — OPEN DAIRY/MEAT MULTI-DECK + GLASS-DOOR DRINKS & ICE CREAM!
    # =========================================================================
    cooler_shell = []
    # 3A. Open-Front Illuminated Multi-Deck Dairy & Fresh Butcher Chiller (X = -4.9 .. +1.3, Y = 5.42, H = 1.92m)
    # 4 chilled shelves strictly at Z = 0.34, 0.78, 1.22, 1.58m!
    cooler_shell.append(create_box("ch_back", (-1.8, 5.76, 0.96), (6.20, 0.12, 1.92), mat_dark_steel(), bevel=0.008, segments=1))
    cooler_shell.append(create_box("ch_base", (-1.8, 5.42, 0.17), (6.20, 0.78, 0.34), mat_steel(), bevel=0.008, segments=1))
    cooler_shell.append(create_box("ch_top", (-1.8, 5.42, 1.88), (6.24, 0.80, 0.14), mat_mkt_emerald, bevel=0.008, segments=1))
    cooler_shell.append(create_box("ch_led", (-1.8, 5.10, 1.80), (6.00, 0.04, 0.035),
                                   mat_screen((0.88, 0.97, 1.0, 1.0), 1.6, "Chiller_Top_LED"), bevel=0.0))
    for sx_end in (-4.88, -2.85, -0.78, 1.28):
        cooler_shell.append(create_box(f"ch_dv_{sx_end}", (sx_end, 5.42, 0.96), (0.06, 0.76, 1.88), mat_dark_steel(), bevel=0.004, segments=1))
    for sz in (0.78, 1.22, 1.58):
        cooler_shell.append(create_box(f"ch_sh_{sz}", (-1.8, 5.48, sz - 0.015), (6.10, 0.56, 0.03), mat_porcelain(), bevel=0.002, segments=1))
        cooler_shell.append(create_box(f"ch_pr_{sz}", (-1.8, 5.19, sz - 0.018), (6.08, 0.015, 0.03), mat_mkt_emerald, bevel=0.0, segments=1))

    # 3B. Tall 3-Door Glass Beverage & Ice Cream Showcase Cooler (HOLLOW illuminated interior so products shine clearly!)
    mat_cooler_glass = mat_tinted_glass("Cooler_Crystal_Glass", (0.86, 0.96, 1.0), 0.14)
    cooler_shell.append(create_box("mk_cl_bk", (4.45, 5.76, 1.12), (4.70, 0.12, 2.24), mat_dark_steel(), bevel=0.008, segments=1))
    cooler_shell.append(create_box("mk_cl_ln", (4.45, 5.68, 1.12), (4.54, 0.03, 1.72), mat_porcelain(), bevel=0.0, segments=1))
    cooler_shell.append(create_box("mk_cl_bs", (4.45, 5.44, 0.20), (4.70, 0.72, 0.40), mat_dark_steel(), bevel=0.008, segments=1))
    cooler_shell.append(create_box("mk_cl_tp", (4.45, 5.44, 2.11), (4.72, 0.74, 0.26), mat_dark_steel(), bevel=0.008, segments=1))
    cooler_shell.append(create_box("mk_cl_hd", (4.45, 5.06, 2.11), (4.62, 0.04, 0.22), mat_mkt_emerald, bevel=0.004, segments=1))
    cooler_shell.append(create_box("mk_cl_led", (4.45, 5.18, 1.96), (4.44, 0.04, 0.035),
                                   mat_screen((0.90, 0.98, 1.0, 1.0), 1.8, "Cooler_LED_Strip"), bevel=0.0))
    for div_x in (2.14, 3.70, 5.20, 6.76):
        cooler_shell.append(create_box(f"mk_cl_sd_{div_x}", (div_x, 5.44, 1.12), (0.07, 0.70, 2.18), mat_dark_steel(), bevel=0.004, segments=1))
    for di, dx in enumerate((2.95, 4.45, 5.95)):
        # Slim chrome/steel door frame stiles + crystal-clear glass pane (transparent raycast pass-through!)
        cooler_shell.append(create_box(f"mk_cl_fl_{di}", (dx - 0.68, 5.10, 1.16), (0.055, 0.045, 1.62), mat_steel(), bevel=0.004, segments=1))
        cooler_shell.append(create_box(f"mk_cl_fr_{di}", (dx + 0.68, 5.10, 1.16), (0.055, 0.045, 1.62), mat_steel(), bevel=0.004, segments=1))
        cooler_shell.append(create_box(f"mk_cl_ft_{di}", (dx, 5.10, 1.95), (1.40, 0.045, 0.05), mat_steel(), bevel=0.004, segments=1))
        cooler_shell.append(create_box(f"mk_cl_fb_{di}", (dx, 5.10, 0.38), (1.40, 0.045, 0.05), mat_steel(), bevel=0.004, segments=1))
        cooler_shell.append(create_box(f"mk_cl_fh_{di}", (dx + 0.56, 5.05, 1.16), (0.025, 0.045, 0.36), mat_chrome(), bevel=0.004, segments=1))
        cooler_shell.append(create_box(f"mk_cl_gl_{di}", (dx, 5.11, 1.16), (1.30, 0.012, 1.54), mat_cooler_glass, bevel=0.0, segments=1))
        for sz in (0.42, 0.92, 1.42):
            cooler_shell.append(create_box(f"mk_cl_sh_{di}_{sz}", (dx, 5.44, sz - 0.015), (1.38, 0.48, 0.025), mat_porcelain(), bevel=0.0, segments=1))
    join_as_named_object(cooler_shell, "Beverage_Cooler")

    # --- CLICKABLE REFRIGERATED PRODUCTS INSIDE THE CHILLER & GLASS COOLERS! ---
    # 3.1 Milk_Carton (Open Chiller Bay 1: X = -4.60..-3.05, Tiers Z=1.22 & Z=1.58)
    mk_parts = []
    mk_cols = [(0.14, 0.46, 0.84, 1.0), (0.14, 0.46, 0.84, 1.0), (0.76, 0.16, 0.16, 1.0), (0.18, 0.56, 0.30, 1.0)]
    for tz in (1.22, 1.58):
        for i in range(8):
            mx = -4.55 + i * 0.20
            mk_parts.extend(_gable_milk_carton(f"mk_{tz}_{i}", offset=(mx, 5.38, tz), accent_color=mk_cols[i % len(mk_cols)]))
    join_as_named_object(mk_parts, "Milk_Carton")

    # 3.2 Yogurt (Open Chiller Bay 1: X = -4.60..-3.05, Tier Z=0.78)
    yg_parts = []
    yg_cols = [
        ("Yogurt_Strawberry", (0.92, 0.42, 0.56, 1.0)),
        ("Yogurt_Blueberry", (0.36, 0.40, 0.82, 1.0)),
        ("Yogurt_Vanilla", (0.95, 0.86, 0.58, 1.0)),
        ("Yogurt_Peach", (0.95, 0.62, 0.32, 1.0)),
    ]
    for i in range(9):
        yx = -4.58 + i * 0.18
        yn, col = yg_cols[i % len(yg_cols)]
        ym = get_material(yn, col, roughness=0.28, coat_weight=0.35)
        yg_parts.append(create_cone(f"yg_c_{i}", (yx, 5.36, 0.78 + 0.055), 0.036, 0.048, 0.11, mat_porcelain(), vertices=12, bevel=0.0))
        yg_parts.append(create_cone(f"yg_b_{i}", (yx, 5.36, 0.78 + 0.062), 0.041, 0.046, 0.055, ym, vertices=12, bevel=0.0))
        yg_parts.append(create_cylinder(f"yg_l_{i}", (yx, 5.36, 0.78 + 0.113), 0.049, 0.006, ym, vertices=12, bevel=0.0))
    join_as_named_object(yg_parts, "Yogurt")

    # 3.3 Butter (Open Chiller Bay 1: X = -4.60..-3.05, Tier Z=0.34)
    bt_parts = []
    mat_but_y = get_material("Butter_Gold_Foil", (0.96, 0.82, 0.24, 1.0), metallic=0.25, roughness=0.32)
    mat_but_w = get_material("Butter_Cream_Wrap", (0.97, 0.94, 0.82, 1.0), roughness=0.40)
    for row in range(2):
        for i in range(6):
            bx = -4.52 + i * 0.26
            bz = 0.34 + 0.034 + row * 0.066
            bt_parts.append(create_box(f"bt_b_{row}_{i}", (bx, 5.36, bz), (0.19, 0.11, 0.064),
                                       mat_but_y if i % 2 == 0 else mat_but_w, bevel=0.005, segments=1))
            bt_parts.append(create_box(f"bt_st_{row}_{i}", (bx, 5.302, bz), (0.12, 0.004, 0.028),
                                       mat_mkt_emerald if i % 2 == 0 else mat_gold(), bevel=0.0, segments=1))
    join_as_named_object(bt_parts, "Butter")

    # 3.4 Cheese (Open Chiller Bay 2: X = -2.65..-0.95, Tiers Z=1.22 & Z=1.58)
    chz_parts = []
    mat_chz_y = get_material("Cheese_Cheddar", (0.96, 0.74, 0.16, 1.0), roughness=0.42)
    mat_chz_r = get_material("Cheese_Gouda_Red", (0.78, 0.14, 0.14, 1.0), roughness=0.30, coat_weight=0.40)
    mat_chz_w = get_material("Cheese_Brie_White", (0.95, 0.93, 0.86, 1.0), roughness=0.55)
    # Round red-wax Gouda wheels + bright golden cheddar wedges!
    for i in range(5):
        cx = -2.55 + i * 0.36
        chz_parts.append(create_cylinder(f"chz_w_{i}", (cx, 5.38, 1.58 + 0.055), 0.13, 0.105,
                                         mat_chz_r if i % 2 == 0 else mat_chz_w, vertices=16, bevel=0.008))
    for i in range(6):
        cx = -2.58 + i * 0.30
        chz_parts.append(create_cone(f"chz_t_{i}", (cx, 5.36, 1.22 + 0.06), 0.115, 0.115, 0.115,
                                     mat_chz_y, vertices=3, bevel=0.005, rotation=(0, 0, math.radians(30))))
    join_as_named_object(chz_parts, "Cheese")

    # 3.5 Egg_Carton (Open Chiller Bay 2: X = -2.65..-0.95, Tier Z=0.78)
    eg_parts = []
    mat_pulp = get_material("Molded_Egg_Pulp", (0.70, 0.63, 0.54, 1.0), roughness=0.86)
    mat_egg_b = get_material("Farm_Brown_Egg", (0.84, 0.64, 0.44, 1.0), roughness=0.45)
    mat_egg_w = get_material("Farm_White_Egg", (0.96, 0.95, 0.92, 1.0), roughness=0.42)
    for ci in range(4):
        ex_c = -2.46 + ci * 0.42
        eg_parts.append(create_box(f"eg_tr_{ci}", (ex_c, 5.38, 0.78 + 0.025), (0.32, 0.19, 0.048), mat_pulp, bevel=0.005, segments=1))
        if ci in (1, 2):
            # Open carton showing eggs clearly!
            eg_parts.append(create_box(f"eg_ld_{ci}", (ex_c, 5.49, 0.78 + 0.115), (0.31, 0.18, 0.020), mat_pulp,
                                       rotation=(math.radians(68), 0, 0), bevel=0.004, segments=1))
            em = mat_egg_b if ci == 1 else mat_egg_w
            for gx in (-0.10, -0.035, 0.035, 0.10):
                for gy in (-0.042, 0.042):
                    eg_parts.append(create_sphere(f"eg_e_{ci}_{gx}_{gy}", (ex_c + gx, 5.38 + gy, 0.78 + 0.068),
                                                  0.026, em, segments=8, rings=6, scale=(0.88, 0.88, 1.25)))
        else:
            eg_parts.append(create_box(f"eg_cl_{ci}", (ex_c, 5.38, 0.78 + 0.068), (0.32, 0.19, 0.042), mat_pulp, bevel=0.006, segments=1))
    join_as_named_object(eg_parts, "Egg_Carton")

    # 3.6 Table_Cream (Open Chiller Bay 2: X = -2.65..-0.95, Tier Z=0.34)
    tc_parts = []
    mat_cream_b = get_material("Cream_Blue_Band", (0.18, 0.48, 0.78, 1.0), roughness=0.38)
    for i in range(7):
        tx = -2.52 + i * 0.24
        tc_parts.append(create_cone(f"tc_c_{i}", (tx, 5.36, 0.34 + 0.065), 0.036, 0.050, 0.13, mat_porcelain(), vertices=12, bevel=0.0))
        tc_parts.append(create_cone(f"tc_b_{i}", (tx, 5.36, 0.34 + 0.072), 0.042, 0.048, 0.055, mat_cream_b, vertices=12, bevel=0.0))
        tc_parts.append(create_cylinder(f"tc_f_{i}", (tx, 5.36, 0.34 + 0.132), 0.051, 0.005, mat_gold(), vertices=12, bevel=0.0))
    join_as_named_object(tc_parts, "Table_Cream")

    # 3.7 Meat (Open Chiller Bay 3: X = -0.60..+1.10, Tiers Z=1.22 & Z=1.58)
    mt_parts = []
    mat_tray_b = get_material("Butcher_Tray_Black", (0.14, 0.14, 0.16, 1.0), roughness=0.45)
    mat_steak = get_material("Fresh_Beef_Ruby", (0.62, 0.10, 0.12, 1.0), roughness=0.36, coat_weight=0.35)
    mat_fat = get_material("Beef_Marbling", (0.94, 0.88, 0.84, 1.0), roughness=0.45)
    for tz in (1.22, 1.58):
        for i in range(4):
            mx = -0.42 + i * 0.44
            mt_parts.append(create_box(f"mt_tr_{tz}_{i}", (mx, 5.38, tz + 0.014), (0.34, 0.24, 0.024), mat_tray_b, bevel=0.004, segments=1))
            mt_parts.append(create_box(f"mt_st_{tz}_{i}", (mx, 5.38, tz + 0.044), (0.26, 0.16, 0.044), mat_steak, bevel=0.012, segments=1))
            mt_parts.append(create_box(f"mt_mb_{tz}_{i}", (mx + 0.03, 5.38, tz + 0.068), (0.16, 0.025, 0.006), mat_fat, bevel=0.0, segments=1))
    join_as_named_object(mt_parts, "Meat")

    # 3.8 Chicken (Open Chiller Bay 3: X = -0.60..+1.10, Tiers Z=0.34 & Z=0.78)
    ck_parts = []
    mat_tray_y = get_material("Poultry_Tray_Yellow", (0.95, 0.82, 0.26, 1.0), roughness=0.42)
    mat_poul = get_material("Fresh_Chicken_Peach", (0.92, 0.72, 0.56, 1.0), roughness=0.38, coat_weight=0.30)
    for tz in (0.34, 0.78):
        for i in range(4):
            cx = -0.42 + i * 0.44
            ck_parts.append(create_box(f"ck_tr_{tz}_{i}", (cx, 5.38, tz + 0.014), (0.34, 0.24, 0.024), mat_tray_y, bevel=0.004, segments=1))
            for di in (-0.075, 0.075):
                ck_parts.append(create_sphere(f"ck_dr_{tz}_{i}_{di}", (cx + di, 5.38, tz + 0.052), 0.056,
                                              mat_poul, segments=10, rings=7, scale=(0.85, 1.45, 0.75)))
    join_as_named_object(ck_parts, "Chicken")

    # 3.9 Bottled_Water (Glass Cooler Door 1: X = 2.95, 3 shelves!)
    bw_parts = []
    mat_wat = get_material("Cooler_Water_Crystal", (0.48, 0.82, 0.98, 1.0), roughness=0.15, coat_weight=0.65)
    mat_wcap = get_material("Water_Cap_Blue", (0.10, 0.44, 0.88, 1.0), roughness=0.32)
    for sz in (0.42, 0.92, 1.42):
        for i in range(5):
            wx = 2.95 + (i - 2) * 0.22
            bw_parts.append(create_cylinder(f"bw_b_{sz}_{i}", (wx, 5.40, sz + 0.115), 0.044, 0.225, mat_wat, vertices=12, bevel=0.004))
            bw_parts.append(create_cylinder(f"bw_l_{sz}_{i}", (wx, 5.40, sz + 0.12), 0.045, 0.068, mat_porcelain(), vertices=12, bevel=0.0))
            bw_parts.append(create_cylinder(f"bw_c_{sz}_{i}", (wx, 5.40, sz + 0.242), 0.018, 0.026, mat_wcap, vertices=10, bevel=0.0))
    join_as_named_object(bw_parts, "Bottled_Water")

    # 3.10 Juice (Glass Cooler Door 2: X = 4.45, 3 shelves!)
    jc_parts = []
    j_cols = [
        ("Cooler_Juice_Orange", (0.96, 0.52, 0.06, 1.0)),
        ("Cooler_Juice_Green", (0.28, 0.68, 0.20, 1.0)),
        ("Cooler_Juice_Berry", (0.74, 0.14, 0.28, 1.0)),
    ]
    for si, sz in enumerate((0.42, 0.92, 1.42)):
        jn, col = j_cols[si % len(j_cols)]
        jm = get_material(jn, col, roughness=0.22, coat_weight=0.45)
        for i in range(5):
            jx = 4.45 + (i - 2) * 0.22
            jc_parts.append(create_cylinder(f"jc_b_{sz}_{i}", (jx, 5.40, sz + 0.12), 0.048, 0.235, jm, vertices=12, bevel=0.004))
            jc_parts.append(create_cylinder(f"jc_l_{sz}_{i}", (jx, 5.40, sz + 0.125), 0.049, 0.075, mat_linen_white(), vertices=12, bevel=0.0))
            jc_parts.append(create_cylinder(f"jc_c_{sz}_{i}", (jx, 5.40, sz + 0.252), 0.022, 0.024, mat_porcelain(), vertices=10, bevel=0.0))
    join_as_named_object(jc_parts, "Juice")

    # 3.11 Ice_Cream (Glass Cooler Door 3: X = 5.95, 3 shelves of colorful pint & gallon tubs!)
    ic_parts = []
    ic_cols = [
        ("IceCream_Pink", (0.94, 0.54, 0.68, 1.0)),
        ("IceCream_Mint", (0.48, 0.84, 0.68, 1.0)),
        ("IceCream_Choc", (0.34, 0.19, 0.12, 1.0)),
        ("IceCream_Van", (0.96, 0.90, 0.72, 1.0)),
    ]
    for si, sz in enumerate((0.42, 0.92, 1.42)):
        for i in range(4):
            ix = 5.95 + (i - 1.5) * 0.28
            icn, col = ic_cols[(si + i) % len(ic_cols)]
            icm = get_material(icn, col, roughness=0.35)
            ic_parts.append(create_cone(f"ic_t_{sz}_{i}", (ix, 5.40, sz + 0.095), 0.068, 0.084, 0.185, icm, vertices=14, bevel=0.003))
            ic_parts.append(create_cylinder(f"ic_ld_{sz}_{i}", (ix, 5.40, sz + 0.195), 0.088, 0.024, mat_porcelain(), vertices=14, bevel=0.004))
            ic_parts.append(create_cylinder(f"ic_lb_{sz}_{i}", (ix, 5.40, sz + 0.098), 0.079, 0.062, mat_linen_white(), vertices=14, bevel=0.0))
    join_as_named_object(ic_parts, "Ice_Cream")

    # =========================================================================
    # 4. ZONE 3: 3 DOUBLE-SIDED 4-TIER GONDOLAS + END-CAPS (100% STOCKED WITH CLICKABLE GROCERIES!)
    # =========================================================================
    mat_gondola_body = get_material("Gondola_Cream_Steel", (0.88, 0.89, 0.90, 1.0), metallic=0.35, roughness=0.38)
    mat_price_rail = get_material("Price_Rail_Emerald", (0.14, 0.45, 0.30, 1.0), roughness=0.35)

    def create_gondola_unit(prefix, cx, cy):
        gp = []
        g_len = 4.60
        spine = create_box(f"{prefix}_sp", (cx, cy, 0.95), (0.07, g_len, 1.90), mat_gondola_body, bevel=0.005, segments=1)
        gp.append(spine)
        for uy in (-2.24, 0.0, 2.24):
            gp.append(create_box(f"{prefix}_up_{uy}", (cx, cy + uy, 0.96), (0.11, 0.06, 1.92), mat_dark_steel(), bevel=0.003, segments=1))
        # Base Kickplate & Tier 1 Deck (top at Z=0.32)
        gp.append(create_box(f"{prefix}_kl", (cx - 0.31, cy, 0.145), (0.52, g_len, 0.29), mat_dark_steel(), bevel=0.004, segments=1))
        gp.append(create_box(f"{prefix}_kr", (cx + 0.31, cy, 0.145), (0.52, g_len, 0.29), mat_dark_steel(), bevel=0.004, segments=1))
        gp.append(create_box(f"{prefix}_dl", (cx - 0.33, cy, 0.305), (0.58, g_len, 0.03), mat_gondola_body, bevel=0.003, segments=1))
        gp.append(create_box(f"{prefix}_dr", (cx + 0.33, cy, 0.305), (0.58, g_len, 0.03), mat_gondola_body, bevel=0.003, segments=1))
        gp.append(create_box(f"{prefix}_pr1l", (cx - 0.625, cy, 0.305), (0.012, g_len, 0.034), mat_price_rail,
                             rotation=(0, math.radians(-15), 0), bevel=0.0, segments=1))
        gp.append(create_box(f"{prefix}_pr1r", (cx + 0.625, cy, 0.305), (0.012, g_len, 0.034), mat_price_rail,
                             rotation=(0, math.radians(15), 0), bevel=0.0, segments=1))
        # Upper 3 Shelf Tiers (top at Z=0.78, 1.24, 1.70)
        for sz in (0.78, 1.24, 1.70):
            gp.append(create_box(f"{prefix}_sl_{sz}", (cx - 0.31, cy, sz - 0.015), (0.54, g_len, 0.03), mat_gondola_body, bevel=0.003, segments=1))
            gp.append(create_box(f"{prefix}_sr_{sz}", (cx + 0.31, cy, sz - 0.015), (0.54, g_len, 0.03), mat_gondola_body, bevel=0.003, segments=1))
            gp.append(create_box(f"{prefix}_prl_{sz}", (cx - 0.585, cy, sz - 0.016), (0.012, g_len, 0.034), mat_price_rail,
                                 rotation=(0, math.radians(-15), 0), bevel=0.0, segments=1))
            gp.append(create_box(f"{prefix}_prr_{sz}", (cx + 0.585, cy, sz - 0.016), (0.012, g_len, 0.034), mat_price_rail,
                                 rotation=(0, math.radians(15), 0), bevel=0.0, segments=1))
        # South End-Cap Plinth & 3 shelves (Y = cy - 2.52, facing South camera!)
        ec_y = cy - 2.52
        gp.append(create_box(f"{prefix}_ecb", (cx, ec_y, 0.145), (1.10, 0.44, 0.29), mat_dark_steel(), bevel=0.004, segments=1))
        for sz in (0.32, 0.78, 1.24):
            gp.append(create_box(f"{prefix}_ecs_{sz}", (cx, ec_y, sz - 0.015), (1.12, 0.48, 0.03), mat_gondola_body, bevel=0.003, segments=1))
        return gp

    g_all = []
    g_all.extend(create_gondola_unit("G1", -3.8, 1.2))
    g_all.extend(create_gondola_unit("G2", -0.8, 1.2))
    g_all.extend(create_gondola_unit("G3", 2.2, 1.2))
    join_as_named_object(g_all, "Gondola_Aisle")

    # === GONDOLA 1 (X = -3.8, East X = -3.46, West X = -4.14, Y = -1.1..3.5) ===
    # East Face: Cereal_Box, Cookies, Sliced_Bread, Jam, Coffee, Mayonnaise, Chips
    place_on_surface(join_as_named_object(_build_cereal_group("cb1", 8, base_y_span=2.0, facing_x=1.0), "Cereal_Box"), -3.46, 2.25, 1.70)
    place_on_surface(join_as_named_object(_build_cookies_group("ck1", 6, facing_x=1.0), "Cookies"), -3.46, -0.15, 1.70)

    # Sliced_Bread (5 artisan loaves on Tier 3 - lean stylized geometry)
    br_parts = []
    mat_loaf = get_material("Artisan_Bread_Crust", (0.82, 0.60, 0.32, 1.0), roughness=0.68)
    for i in range(5):
        oy = (i - 2.0) * 0.30
        br_parts.append(create_box(f"br_lf_{i}", (0, oy, 0.056), (0.22, 0.13, 0.105), mat_loaf, bevel=0.016, segments=1))
        br_parts.append(create_cylinder(f"br_cr_{i}", (0, oy, 0.102), 0.064, 0.215, mat_loaf, vertices=10, bevel=0.0,
                                        rotation=(0, math.radians(90), 0), scale=(0.48, 1.0, 1.0)))
        br_parts.append(create_cone(f"br_nk_{i}", (0.128, oy, 0.055), 0.014, 0.034, 0.042,
                                    mat_tinted_glass("Bread_Wrap", (0.95, 0.94, 0.90), 0.45), vertices=8, bevel=0.0,
                                    rotation=(0, math.radians(-90), 0)))
        br_parts.append(create_box(f"br_cl_{i}", (0.118, oy, 0.062), (0.006, 0.026, 0.026), mat_velvet_red(), bevel=0.0, segments=1))
    place_on_surface(join_as_named_object(br_parts, "Sliced_Bread"), -3.46, 2.25, 1.24)
    place_on_surface(join_as_named_object(_build_jam_group("jm1", 7), "Jam"), -3.46, -0.05, 1.24)

    place_on_surface(join_as_named_object(_build_coffee_group("cf1", 8, facing_x=1.0), "Coffee"), -3.46, 2.20, 0.78)

    # Mayonnaise (5 jars on Tier 2)
    my_parts = []
    mat_mayo = get_material("Creamy_Mayo", (0.96, 0.94, 0.84, 1.0), roughness=0.28, coat_weight=0.35)
    mat_mayo_lbl = get_material("Mayo_Navy_Label", (0.10, 0.24, 0.54, 1.0), roughness=0.38)
    for i in range(5):
        oy = (i - 2.0) * 0.16
        my_parts.append(create_cylinder(f"my_j_{i}", (0, oy, 0.075), 0.046, 0.148, mat_mayo, vertices=14, bevel=0.006))
        my_parts.append(create_cylinder(f"my_lb_{i}", (0, oy, 0.076), 0.047, 0.058, mat_mayo_lbl, vertices=14, bevel=0.0))
        my_parts.append(create_cylinder(f"my_ld_{i}", (0, oy, 0.160), 0.042, 0.022, mat_gold(), vertices=14, bevel=0.003))
    place_on_surface(join_as_named_object(my_parts, "Mayonnaise"), -3.46, -0.10, 0.78)

    place_on_surface(join_as_named_object(_build_chips_group("chp1", 12, facing_x=1.0), "Chips"), -3.46, 1.20, 0.32)

    # Gondola 1 West Face (so orbiting around the Produce side shows 100% stocked clickable goods!)
    place_on_surface(join_as_named_object(_build_cereal_group("cb2", 9, base_y_span=3.0, facing_x=-1.0), "Cereal_Box_2"), -4.14, 1.20, 1.70)
    place_on_surface(join_as_named_object(_build_cookies_group("ck2", 9, facing_x=-1.0), "Cookies_2"), -4.14, 1.20, 1.24)
    place_on_surface(join_as_named_object(_build_coffee_group("cf2", 9, facing_x=-1.0), "Coffee_2"), -4.14, 1.20, 0.78)
    place_on_surface(join_as_named_object(_build_chips_group("chp2", 10, facing_x=-1.0), "Chips_2"), -4.14, 1.20, 0.32)

    # Gondola 1 South End-Cap (X=-3.8, Y=-1.34) — Bright Chips Promotional Tower!
    ec1 = _build_chips_group("ec_chp_1", 4, facing_x=1.0)
    ec1_obj = join_as_named_object(ec1, "Chips_3")
    place_on_surface(ec1_obj, -3.80, -1.32, 0.78, rotation=(0, 0, math.radians(-90)))
    ec1b_obj = join_as_named_object(_build_cookies_group("ec_ck_1", 4, facing_x=1.0), "Cookies_3")
    place_on_surface(ec1b_obj, -3.80, -1.32, 1.24, rotation=(0, 0, math.radians(-90)))

    # === GONDOLA 2 (X = -0.8, East X = -0.46, West X = -1.14, Y = -1.1..3.5) ===
    place_on_surface(join_as_named_object(_build_pasta_group("ps1", 10, facing_x=1.0), "Pasta"), -0.46, 2.25, 1.70)
    place_on_surface(join_as_named_object(_build_soup_cans_group("sp1", cols=8), "Canned_Soup"), -0.46, -0.05, 1.70)

    # Ketchup (7 glossy red bottles on Tier 3)
    kt_parts = []
    mat_ketchup = get_material("Rich_Tomato_Ketchup", (0.72, 0.08, 0.08, 1.0), roughness=0.22, coat_weight=0.45)
    for i in range(7):
        oy = (i - 3.0) * 0.16
        kt_parts.append(create_cylinder(f"kt_b_{i}", (0, oy, 0.072), 0.038, 0.14, mat_ketchup, vertices=12, bevel=0.004))
        kt_parts.append(create_cone(f"kt_n_{i}", (0, oy, 0.170), 0.036, 0.017, 0.062, mat_ketchup, vertices=12, bevel=0.0))
        kt_parts.append(create_cylinder(f"kt_lb_{i}", (0, oy, 0.072), 0.039, 0.052, mat_linen_white(), vertices=12, bevel=0.0))
        kt_parts.append(create_cylinder(f"kt_cp_{i}", (0, oy, 0.212), 0.018, 0.022, mat_porcelain(), vertices=10, bevel=0.0))
    place_on_surface(join_as_named_object(kt_parts, "Ketchup"), -0.46, 2.30, 1.24)

    # Canned_Tuna (12 tins stacked 2 high on Tier 3)
    tuna_parts = []
    mat_tuna_lbl = get_material("Ocean_Tuna_Label", (0.12, 0.38, 0.68, 1.0), roughness=0.42)
    for r in range(2):
        cz = r * 0.058
        for i in range(6):
            oy = (i - 2.5) * 0.135
            tuna_parts.append(create_cylinder(f"tn_c_{r}_{i}", (0, oy, cz + 0.028), 0.048, 0.055, mat_steel(), vertices=14, bevel=0.0))
            tuna_parts.append(create_cylinder(f"tn_l_{r}_{i}", (0, oy, cz + 0.028), 0.049, 0.038, mat_tuna_lbl, vertices=14, bevel=0.0))
    place_on_surface(join_as_named_object(tuna_parts, "Canned_Tuna"), -0.46, -0.05, 1.24)

    # Cooking_Oil (7 waist-grip golden oil bottles on Tier 2)
    oil_parts = []
    mat_oil = get_material("Golden_Olive_Sunflower_Oil", (0.90, 0.72, 0.14, 1.0), roughness=0.14, coat_weight=0.55)
    mat_oil_cap = get_material("Emerald_Pour_Cap", (0.14, 0.48, 0.24, 1.0), roughness=0.35)
    for i in range(7):
        oy = (i - 3.0) * 0.165
        oil_parts.append(create_cylinder(f"ol_b_{i}", (0, oy, 0.095), 0.040, 0.185, mat_oil, vertices=12, bevel=0.005))
        oil_parts.append(create_cylinder(f"ol_l_{i}", (0, oy, 0.10), 0.041, 0.062, mat_linen_white(), vertices=12, bevel=0.0))
        oil_parts.append(create_cone(f"ol_n_{i}", (0, oy, 0.205), 0.038, 0.017, 0.045, mat_oil, vertices=12, bevel=0.0))
        oil_parts.append(create_cylinder(f"ol_c_{i}", (0, oy, 0.238), 0.018, 0.024, mat_oil_cap, vertices=10, bevel=0.0))
    place_on_surface(join_as_named_object(oil_parts, "Cooking_Oil"), -0.46, 2.25, 0.78)
    place_on_surface(join_as_named_object(_build_beans_group("bn1", 7, facing_x=1.0), "Beans"), -0.46, -0.05, 0.78)
    place_on_surface(join_as_named_object(_build_rice_group("rc1", 10), "Rice"), -0.46, 1.20, 0.32)

    # Gondola 2 West Face
    place_on_surface(join_as_named_object(_build_pasta_group("ps2", 12, facing_x=-1.0), "Pasta_2"), -1.14, 1.20, 1.70)
    place_on_surface(join_as_named_object(_build_soup_cans_group("sp2", cols=10), "Canned_Soup_2"), -1.14, 1.20, 1.24)
    place_on_surface(join_as_named_object(_build_beans_group("bn2", 10, facing_x=-1.0), "Beans_2"), -1.14, 1.20, 0.78)
    place_on_surface(join_as_named_object(_build_rice_group("rc2", 8), "Rice_2"), -1.14, 1.20, 0.32)

    # Gondola 2 South End-Cap (X=-0.8, Y=-1.32) — Soda Cans & Bottles Promotional Display!
    place_on_surface(join_as_named_object(_build_soda_group("ec_sd_1", 6), "Soda_2"), -0.80, -1.32, 0.78, rotation=(0, 0, math.radians(-90)))
    place_on_surface(join_as_named_object(_build_soup_cans_group("ec_sp_1", cols=5), "Canned_Soup_3"), -0.80, -1.32, 1.24, rotation=(0, 0, math.radians(-90)))

    # === GONDOLA 3 (X = +2.2, East X = +2.54, West X = +1.86, Y = -1.1..3.5) ===
    place_on_surface(join_as_named_object(_build_shampoo_group("sh1", 10), "Shampoo"), 2.54, 2.25, 1.70)
    place_on_surface(join_as_named_object(_build_soap_group("so1", 9), "Soap"), 2.54, -0.05, 1.70)
    place_on_surface(join_as_named_object(_build_soda_group("sd1", 12), "Soda"), 2.54, 2.20, 1.24)
    place_on_surface(join_as_named_object(_build_juice_group("jc2", 8, facing_x=1.0), "Juice_2"), 2.54, -0.10, 1.24)
    place_on_surface(join_as_named_object(_build_detergent_group("dt1", 10), "Detergent"), 2.54, 1.20, 0.78)
    place_on_surface(join_as_named_object(_build_toilet_paper_group("tp1", packs=5), "Toilet_Paper"), 2.54, 1.20, 0.32)

    # Gondola 3 West Face
    place_on_surface(join_as_named_object(_build_shampoo_group("sh2", 10), "Shampoo_2"), 1.86, 1.20, 1.70)
    place_on_surface(join_as_named_object(_build_soda_group("sd3", 12), "Soda_3"), 1.86, 1.20, 1.24)
    place_on_surface(join_as_named_object(_build_detergent_group("dt2", 8), "Detergent_2"), 1.86, 1.20, 0.78)
    place_on_surface(join_as_named_object(_build_toilet_paper_group("tp2", packs=4), "Toilet_Paper_2"), 1.86, 1.20, 0.32)

    # Gondola 3 South End-Cap (X=2.2, Y=-1.32) — Toilet Paper & Detergent Tower!
    place_on_surface(join_as_named_object(_build_toilet_paper_group("tp3", packs=2), "Toilet_Paper_3"), 2.20, -1.32, 0.32, rotation=(0, 0, math.radians(-90)))
    place_on_surface(join_as_named_object(_build_detergent_group("dt3", 3), "Detergent_3"), 2.20, -1.32, 0.78, rotation=(0, 0, math.radians(-90)))

    # =========================================================================
    # 5. ZONE 4: CHECKOUT & ENTRANCE (Counter, Conveyor Belt, Scanner, Register, Card Reader, Bags, Carts, Baskets!)
    # =========================================================================
    # 5.1 Checkout_Counter (X = 5.20, Y = -2.50, Z = 0.0, top_z = 0.90m)
    cc_parts = [
        create_box("cc_bs", (0, 0, 0.425), (1.38, 2.90, 0.85), mat_steel(), bevel=0.010, segments=1),
        create_box("cc_tr", (-0.70, 0, 0.425), (0.03, 2.80, 0.76), mat_mkt_emerald, bevel=0.004, segments=1),
        create_box("cc_dk", (0.36, 0, 0.875), (0.66, 2.94, 0.05), mat_steel(), bevel=0.006, segments=1),
    ]
    place_on_surface(join_as_named_object(cc_parts, "Checkout_Counter"), 5.20, -2.50, 0.0)

    # 5.2 Conveyor_Belt (Separate clickable moving rubber belt + customer divider + groceries on belt!)
    cb_belt_parts = [
        create_box("cb_bed", (0, 0, 0.020), (0.72, 2.74, 0.040), mat_chrome(), bevel=0.005, segments=1),
        create_box("cb_rub", (0, 0, 0.044), (0.64, 2.58, 0.016),
                   get_material("Conveyor_Rubber_Black", (0.08, 0.08, 0.09, 1.0), roughness=0.72), bevel=0.002, segments=1),
        create_box("cb_div", (0, 0.45, 0.068), (0.58, 0.036, 0.032), mat_gold(), bevel=0.004, segments=1),
    ]
    for ri in range(10):
        ry = -1.10 + ri * 0.24
        cb_belt_parts.append(create_box(f"cb_rib_{ri}", (0, ry, 0.053), (0.60, 0.014, 0.004), mat_dark_steel(), bevel=0.0, segments=1))
    place_on_surface(join_as_named_object(cb_belt_parts, "Conveyor_Belt"), 4.88, -2.50, 0.86)

    # 5.3 Cash_Register (on Checkout_Counter Z=0.90)
    cr_parts = create_appliance_chassis(
        "Cash_Register", (0.40, 0.38, 0.11),
        body_mat=mat_dark_steel(), inner_mat=mat_chrome(),
        cavity_face='-Y', cavity_margin=0.02, cavity_depth=0.0,
        doors=[{'center': (0, -0.195, 0.055), 'size': (0.37, 0.015, 0.085), 'mat': mat_steel(), 'bevel': 0.004}],
        feet_height=0.008
    )
    cr_parts.extend([
        create_cylinder("cr_nk", (0, 0.04, 0.18), 0.028, 0.16, mat_chrome(), vertices=12),
        create_box("cr_mn", (0, -0.02, 0.29), (0.32, 0.026, 0.21), mat_dark_steel(), rotation=(math.radians(24), 0, 0), bevel=0.005, segments=1),
        create_box("cr_sc", (0, -0.034, 0.295), (0.29, 0.004, 0.18),
                   mat_screen((0.20, 0.76, 0.56, 1.0), 1.5, "POS_Screen"), rotation=(math.radians(24), 0, 0), bevel=0.0, segments=1),
        create_box("cr_pr", (0.14, 0.11, 0.155), (0.11, 0.13, 0.09), mat_dark_steel(), bevel=0.006, segments=1),
        create_box("cr_rc", (0.14, 0.11, 0.215), (0.075, 0.004, 0.05), mat_porcelain(), rotation=(math.radians(-18), 0, 0), bevel=0.0, segments=1),
    ])
    place_on_surface(join_as_named_object(cr_parts, "Cash_Register"), 5.54, -1.55, 0.90)

    # 5.4 Barcode_Scanner (on Checkout_Counter Z=0.90)
    bs_parts = [
        create_cylinder("bs_dk", (0, 0, 0.02), 0.058, 0.04, mat_dark_steel(), vertices=16, bevel=0.004),
        create_curved_tube("bs_st", [(0, 0.01, 0.04), (0, 0.03, 0.11), (0, 0.0, 0.175)], radius=0.015, material=mat_dark_steel(), bevel_res=2),
        create_box("bs_hd", (0, -0.035, 0.185), (0.068, 0.105, 0.052), mat_steel(), rotation=(math.radians(22), 0, 0), bevel=0.008, segments=1),
        create_box("bs_wn", (0, -0.088, 0.205), (0.054, 0.006, 0.034),
                   mat_screen((0.92, 0.16, 0.16, 1.0), 1.7, "Scanner_Beam"), rotation=(math.radians(22), 0, 0), bevel=0.0, segments=1),
    ]
    place_on_surface(join_as_named_object(bs_parts, "Barcode_Scanner"), 5.36, -2.40, 0.90)

    # 5.5 Card_Reader (on Checkout_Counter Z=0.90)
    cd_parts = [
        create_cylinder("cd_bs", (0, 0, 0.01), 0.048, 0.02, mat_dark_steel(), vertices=14),
        create_cylinder("cd_pl", (0, 0, 0.065), 0.016, 0.10, mat_chrome(), vertices=12),
        create_box("cd_bd", (0, 0, 0.145), (0.105, 0.185, 0.038), mat_dark_steel(), rotation=(math.radians(34), 0, 0), bevel=0.006, segments=1),
        create_box("cd_sc", (0, -0.032, 0.178), (0.082, 0.068, 0.004),
                   mat_screen((0.22, 0.68, 0.92, 1.0), 1.5, "NFC_Screen"), rotation=(math.radians(34), 0, 0), bevel=0.0, segments=1),
        create_box("cd_pd", (0, 0.038, 0.132), (0.080, 0.072, 0.005), mat_steel(), rotation=(math.radians(34), 0, 0), bevel=0.0, segments=1),
    ]
    place_on_surface(join_as_named_object(cd_parts, "Card_Reader"), 5.54, -3.20, 0.90)

    # 5.6 Grocery_Bags (Standing brown kraft paper bags & green reusable cloth tote with baguette & greens!)
    gb_parts = []
    mat_kraft = get_material("Grocery_Kraft_Paper", (0.72, 0.54, 0.34, 1.0), roughness=0.80)
    mat_tote = get_material("Grocery_Reusable_Green", (0.14, 0.48, 0.26, 1.0), roughness=0.68)
    mat_bagu = get_material("Bag_Baguette", (0.84, 0.60, 0.28, 1.0), roughness=0.65)
    for bi, (bx, by, bm) in enumerate([(-0.18, 0.0, mat_kraft), (0.18, 0.06, mat_tote), (0.0, -0.22, mat_kraft)]):
        gb_parts.append(create_box(f"gb_b_{bi}", (bx, by, 0.21), (0.28, 0.18, 0.40), bm, bevel=0.008, segments=1))
        for hx in (-0.06, 0.06):
            gb_parts.append(create_torus(f"gb_h_{bi}_{hx}", (bx, by + hx * 1.1, 0.42), 0.055, 0.008, bm,
                                         major_segments=12, minor_segments=6, rotation=(math.radians(90), 0, 0)))
    # Peek-out baguette & leafy celery tops from the bags!
    gb_parts.append(create_cylinder("gb_bg", (-0.16, 0.0, 0.48), 0.036, 0.26, mat_bagu, vertices=10,
                                    rotation=(0, math.radians(14), 0)))
    gb_parts.append(create_sphere("gb_lf", (0.18, 0.06, 0.45), 0.085, mat_leaf, segments=8, rings=6, scale=(1.1, 0.9, 1.2)))
    place_on_surface(join_as_named_object(gb_parts, "Grocery_Bags"), 4.10, -3.95, 0.0)

    # 5.7 Shopping_Basket (Stack of 3 colorful slotted plastic grocery baskets with metal handles!)
    bk_parts = []
    mat_bk_r = get_material("Basket_Red", (0.80, 0.12, 0.14, 1.0), roughness=0.35)
    mat_bk_g = get_material("Basket_Emerald", (0.12, 0.48, 0.26, 1.0), roughness=0.35)
    for si in range(3):
        sz = si * 0.11
        bm = mat_bk_r if si % 2 == 0 else mat_bk_g
        bk_parts.append(create_recessed_box(
            f"bk_bx_{si}", (0, 0, sz + 0.12), (0.44, 0.30, 0.22),
            cavity_face='+Z', margin=(0.03, 0.03), cavity_depth=0.18,
            outer_mat=bm, inner_mat=bm, bevel=0.006
        ))
        if si == 2:
            bk_parts.append(create_curved_tube(
                "bk_hnd", [(-0.18, 0.0, sz + 0.23), (-0.18, 0.0, sz + 0.37), (0.18, 0.0, sz + 0.37), (0.18, 0.0, sz + 0.23)],
                radius=0.010, material=mat_chrome(), bevel_res=2
            ))
    place_on_surface(join_as_named_object(bk_parts, "Shopping_Basket"), 3.30, -4.55, 0.0)

    # 5.8 Shopping_Cart (Full tubular wire-grid supermarket cart stocked with groceries at X=1.35, Y=-4.35!)
    def _build_cart(prefix, with_groceries=True):
        sc_parts = []
        sc_parts.append(create_curved_tube(
            f"{prefix}_chs",
            [(-0.24, -0.34, 0.15), (-0.24, 0.36, 0.15), (0.24, 0.36, 0.15), (0.24, -0.34, 0.15),
             (0.24, -0.38, 0.88), (-0.24, -0.38, 0.88), (-0.24, -0.34, 0.15)],
            radius=0.013, material=mat_chrome(), bevel_res=2
        ))
        for wx in (-0.23, 0.23):
            for wy in (-0.30, 0.32):
                sc_parts.append(create_box(f"{prefix}_fk_{wx}_{wy}", (wx, wy, 0.105), (0.032, 0.045, 0.07), mat_steel(), bevel=0.003, segments=1))
                sc_parts.append(create_cylinder(f"{prefix}_wh_{wx}_{wy}", (wx, wy, 0.055), 0.055, 0.026, mat_dark_steel(),
                                                vertices=12, rotation=(0, math.radians(90), 0)))
        for ri, (rz, rx, ry) in enumerate([(0.42, 0.24, 0.34), (0.56, 0.255, 0.36), (0.70, 0.27, 0.38), (0.84, 0.285, 0.40)]):
            sc_parts.append(create_curved_tube(
                f"{prefix}_rg_{ri}",
                [(-rx, -ry, rz), (rx, -ry, rz), (rx, ry, rz), (-rx, ry, rz)],
                radius=0.008 if ri == 3 else 0.005, material=mat_chrome(), closed=True, bevel_res=2
            ))
        for vx in (-0.24, -0.12, 0.0, 0.12, 0.24):
            sc_parts.append(create_cylinder(f"{prefix}_rbf_{vx}", (vx, 0.37, 0.63), 0.004, 0.43, mat_chrome(), vertices=6, rotation=(math.radians(-8), 0, 0)))
            sc_parts.append(create_cylinder(f"{prefix}_rbb_{vx}", (vx, -0.37, 0.63), 0.004, 0.43, mat_chrome(), vertices=6, rotation=(math.radians(8), 0, 0)))
            sc_parts.append(create_cylinder(f"{prefix}_wb_{vx}", (vx, 0.0, 0.42), 0.004, 0.68, mat_chrome(), vertices=6, rotation=(math.radians(90), 0, 0)))
        for vy in (-0.24, -0.06, 0.12, 0.30):
            sc_parts.append(create_cylinder(f"{prefix}_rbl_{vy}", (-0.26, vy, 0.63), 0.004, 0.43, mat_chrome(), vertices=6, rotation=(0, math.radians(-6), 0)))
            sc_parts.append(create_cylinder(f"{prefix}_rbr_{vy}", (0.26, vy, 0.63), 0.004, 0.43, mat_chrome(), vertices=6, rotation=(0, math.radians(6), 0)))
        sc_parts.append(create_cylinder(f"{prefix}_hnd", (0, -0.45, 0.92), 0.017, 0.54, mat_velvet_red(), vertices=12, rotation=(0, math.radians(90), 0)))
        sc_parts.append(create_box(f"{prefix}_cs", (0, -0.26, 0.68), (0.36, 0.018, 0.24), mat_velvet_red(), rotation=(math.radians(16), 0, 0), bevel=0.004, segments=1))
        if with_groceries:
            # Fill the cart with colorful pantry boxes, milk carton, bread loaf & fruit so it feels mid-shop!
            sc_parts.append(create_box(f"{prefix}_g1", (-0.11, 0.12, 0.58), (0.14, 0.18, 0.26), get_material("Cereal_Honey", (0.92, 0.68, 0.12, 1.0)), bevel=0.004, segments=1))
            sc_parts.append(create_box(f"{prefix}_g2", (0.10, 0.15, 0.54), (0.14, 0.16, 0.20), get_material("Pasta_Box_Navy", (0.09, 0.22, 0.54, 1.0)), bevel=0.004, segments=1))
            sc_parts.extend(_gable_milk_carton(f"{prefix}_gm", offset=(0.08, -0.06, 0.44), accent_color=(0.14, 0.46, 0.84, 1.0)))
            sc_parts.append(create_sphere(f"{prefix}_ga", (-0.12, -0.08, 0.52), 0.09, mat_let1, segments=8, rings=6))
            sc_parts.append(create_sphere(f"{prefix}_go", (-0.02, 0.22, 0.50), 0.075, mat_org, segments=8, rings=6))
        return sc_parts

    place_on_surface(join_as_named_object(_build_cart("sc1", with_groceries=True), "Shopping_Cart"), 1.35, -4.35, 0.0, rotation=(0, 0, math.radians(-28)))
    place_on_surface(join_as_named_object(_build_cart("sc2", with_groceries=False), "Shopping_Cart_2"), 2.35, -5.75, 0.0, rotation=(0, 0, math.radians(18)))

    export_glb(os.path.join(OUTPUT_WORLDS_DIR, "supermarket.glb"))
    print("COLOSSAL SUPERMARKET EXPORTED SUCCESSFULLY!\n")


if __name__ == "__main__":
    build_supermarket_pro()
