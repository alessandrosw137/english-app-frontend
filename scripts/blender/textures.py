import bpy
import numpy as np
import math


def _value_noise_2d(h, w, scale_y, scale_x, seed=0):
    """Generates seamless tileable 2D smooth value noise in [0, 1] using numpy."""
    rng = np.random.default_rng(seed)
    gy = max(2, int(scale_y))
    gx = max(2, int(scale_x))
    grid = rng.random((gy, gx), dtype=np.float32)

    ys = np.linspace(0, gy, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, gx, w, endpoint=False, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32) % gy
    x0 = np.floor(xs).astype(np.int32) % gx
    y1 = (y0 + 1) % gy
    x1 = (x0 + 1) % gx

    fy = ys - np.floor(ys)
    fx = xs - np.floor(xs)
    # Quintic smoothstep
    fy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0)
    fx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0)

    c00 = grid[np.ix_(y0, x0)]
    c10 = grid[np.ix_(y0, x1)]
    c01 = grid[np.ix_(y1, x0)]
    c11 = grid[np.ix_(y1, x1)]

    nx0 = c00 * (1.0 - fx[None, :]) + c10 * fx[None, :]
    nx1 = c01 * (1.0 - fx[None, :]) + c11 * fx[None, :]
    return nx0 * (1.0 - fy[:, None]) + nx1 * fy[:, None]


def _fbm_2d(h, w, base_y=6, base_x=6, octaves=4, seed=42):
    """Seamless tileable Fractal Brownian Motion in [0, 1]."""
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        acc += amp * _value_noise_2d(h, w, base_y * (2 ** i), base_x * (2 ** i), seed=seed + i * 131)
        norm += amp
        amp *= 0.5
    return acc / max(norm, 1e-6)


def _height_to_normal(height_map, strength=2.2):
    """Converts a tileable 2D height field [0,1] into an OpenGL tangent-space normal map RGBA [0,1]."""
    dx = (np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)) * strength
    dy = (np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)) * strength
    nz = np.ones_like(height_map)
    length = np.sqrt(dx * dx + dy * dy + nz * nz) + 1e-6
    nx = (-dx / length) * 0.5 + 0.5
    ny = (-dy / length) * 0.5 + 0.5
    nz = (nz / length) * 0.5 + 0.5
    h, w = height_map.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(nx, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(ny, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(nz, 0.0, 1.0)
    return rgba


def _register_image(name, rgba_array, is_color=True):
    """Creates/reuses a packed Blender Image datablock from an (H, W, 4) float32 array in [0, 1]."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    h, w, _ = rgba_array.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'sRGB' if is_color else 'Non-Color'
    img.pixels.foreach_set(rgba_array.ravel())
    img.pack()
    return img


def _mix_colors(t, col_a, col_b):
    t3 = np.clip(t, 0.0, 1.0)[:, :, None]
    a = np.array(col_a, dtype=np.float32)[None, None, :]
    b = np.array(col_b, dtype=np.float32)[None, None, :]
    return a * (1.0 - t3) + b * t3


def _to_rgba(rgb):
    h, w, _ = rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    return rgba


# ==============================================================================
# PROCEDURAL STYLIZED GAME-ART PBR TEXTURE GENERATORS (256x256, PACKED IN GLB)
# ==============================================================================
def get_procedural_texture_set(kind, size=256):
    """
    Returns (albedo_img, normal_img_or_None) for a named procedural PBR texture set.
    Colors are generated in sRGB space so they look crisp and warm in both Blender & Three.js.
    """
    albedo_name = f"TEX_{kind}_Color"
    normal_name = f"TEX_{kind}_Normal"
    if albedo_name in bpy.data.images:
        return bpy.data.images[albedo_name], bpy.data.images.get(normal_name)

    h = w = size
    y = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)[None, :]

    normal_img = None

    if kind in ('wood_oak', 'wood_walnut', 'wood_ash'):
        if kind == 'wood_oak':
            c_light, c_dark, seed = (0.76, 0.56, 0.34), (0.52, 0.34, 0.18), 11
        elif kind == 'wood_walnut':
            c_light, c_dark, seed = (0.42, 0.27, 0.16), (0.22, 0.13, 0.07), 22
        else:
            c_light, c_dark, seed = (0.82, 0.70, 0.52), (0.64, 0.50, 0.34), 33

        warp = _fbm_2d(h, w, 4, 4, octaves=3, seed=seed) * 0.055
        rings = np.sin((x * 12.0 + warp * 2.4) * 2.0 * math.pi) * 0.5 + 0.5
        fine = _fbm_2d(h, w, 4, 56, octaves=3, seed=seed + 7)
        grain = 0.35 * rings + 0.65 * fine

        # Subtle architectural plank seam lines (4 straight planks across UV tile + staggered end joints)
        plank_id = np.floor(x * 4.0)
        plank_tone = ((plank_id * 17.0) % 4.0) / 4.0 * 0.14 - 0.07
        seam_x = np.minimum(np.mod(x * 4.0, 1.0), 1.0 - np.mod(x * 4.0, 1.0))
        end_y = np.mod(y * 1.0 + (plank_id % 2) * 0.5, 1.0)
        seam_y = np.minimum(end_y, 1.0 - end_y)
        seam_mask = np.clip(np.minimum(seam_x / 0.022, seam_y / 0.008), 0.0, 1.0)

        rgb = _mix_colors(grain + plank_tone, c_dark, c_light)
        rgb *= (0.72 + 0.28 * seam_mask[:, :, None])
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        height = grain * 0.35 + seam_mask * 0.65
        normal_img = _register_image(normal_name, _height_to_normal(height, 1.8), is_color=False)

    elif kind == 'wood_parquet':
        # Classic chevron/herringbone warm oak-walnut parquet
        u = x * 6.0
        v = y * 6.0
        col_idx = np.floor(u)
        flip = np.where((col_idx % 2) == 0, 1.0, -1.0)
        diag = np.mod(v + flip * np.mod(u, 1.0) * 0.65, 1.0)
        seam_u = np.minimum(np.mod(u, 1.0), 1.0 - np.mod(u, 1.0))
        seam_d = np.minimum(diag, 1.0 - diag)
        seam = np.clip(np.minimum(seam_u, seam_d) / 0.045, 0.0, 1.0)
        grain = _fbm_2d(h, w, 12, 32, octaves=3, seed=51)
        tone = (np.mod(col_idx + np.floor(v + flip * np.mod(u, 1.0) * 0.65), 3.0) / 3.0) * 0.28
        rgb = _mix_colors(0.35 + grain * 0.45 + tone * 0.35, (0.30, 0.17, 0.09), (0.64, 0.41, 0.22))
        rgb *= (0.62 + 0.38 * seam[:, :, None])
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(seam * 0.7 + grain * 0.3, 2.0), is_color=False)

    elif kind in ('marble_nero', 'marble_carrara'):
        f1 = _fbm_2d(h, w, 4, 4, octaves=4, seed=61 if kind == 'marble_nero' else 71)
        f2 = _fbm_2d(h, w, 8, 8, octaves=3, seed=62 if kind == 'marble_nero' else 72)
        veins = np.abs(np.sin((x * 2.5 + y * 1.8 + f1 * 2.4) * math.pi))
        vein_sharp = np.power(1.0 - veins, 6.0)
        if kind == 'marble_nero':
            rgb = _mix_colors(f2 * 0.45, (0.09, 0.10, 0.13), (0.18, 0.20, 0.25))
            gold_vein = np.array([0.82, 0.69, 0.40], dtype=np.float32)[None, None, :]
            rgb = rgb * (1.0 - vein_sharp[:, :, None] * 0.75) + gold_vein * (vein_sharp[:, :, None] * 0.75)
        else:
            rgb = _mix_colors(f2 * 0.35, (0.86, 0.85, 0.82), (0.95, 0.94, 0.91))
            gray_vein = np.array([0.62, 0.61, 0.59], dtype=np.float32)[None, None, :]
            rgb = rgb * (1.0 - vein_sharp[:, :, None] * 0.48) + gray_vein * (vein_sharp[:, :, None] * 0.48)
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(1.0 - vein_sharp * 0.25 + f2 * 0.15, 0.8), is_color=False)

    elif kind in ('plaster_warm', 'plaster_cream', 'plaster_travertine'):
        n1 = _fbm_2d(h, w, 6, 6, octaves=4, seed=81)
        n2 = _fbm_2d(h, w, 24, 24, octaves=2, seed=82)
        mix = 0.70 * n1 + 0.30 * n2
        if kind == 'plaster_warm':
            rgb = _mix_colors(mix, (0.82, 0.78, 0.72), (0.92, 0.89, 0.84))
        elif kind == 'plaster_travertine':
            bands = np.sin(y * 14.0 * math.pi + n1 * 3.0) * 0.5 + 0.5
            rgb = _mix_colors(0.6 * mix + 0.4 * bands, (0.76, 0.70, 0.61), (0.88, 0.83, 0.75))
        else:
            rgb = _mix_colors(mix, (0.86, 0.85, 0.83), (0.94, 0.93, 0.91))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(mix, 0.9), is_color=False)

    elif kind in ('fabric_oatmeal', 'fabric_navy', 'fabric_burgundy', 'fabric_linen', 'fabric_sage'):
        wx = np.sin(x * 64.0 * 2.0 * math.pi) * 0.5 + 0.5
        wy = np.sin(y * 64.0 * 2.0 * math.pi) * 0.5 + 0.5
        weave = np.where((np.floor(x * 64.0) + np.floor(y * 64.0)) % 2 == 0, wx, wy)
        soft = _fbm_2d(h, w, 8, 8, octaves=3, seed=91)
        pat = 0.55 * weave + 0.45 * soft
        palettes = {
            'fabric_oatmeal':  ((0.76, 0.71, 0.63), (0.88, 0.84, 0.77)),
            'fabric_navy':     ((0.16, 0.25, 0.40), (0.28, 0.39, 0.56)),
            'fabric_burgundy': ((0.18, 0.02, 0.04), (0.34, 0.05, 0.08)),
            'fabric_linen':    ((0.85, 0.83, 0.78), (0.95, 0.93, 0.89)),
            'fabric_sage':     ((0.36, 0.50, 0.42), (0.50, 0.65, 0.55)),
        }
        c_dark, c_light = palettes[kind]
        rgb = _mix_colors(pat, c_dark, c_light)
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(weave * 0.7 + soft * 0.3, 1.5), is_color=False)

    elif kind == 'grass_stylized':
        # Hand-painted Nintendo / Ghibli lush stylized lawn with sunlit dapples and fine grass strokes
        macro = _fbm_2d(h, w, 5, 5, octaves=3, seed=101)
        blades = _fbm_2d(h, w, 32, 16, octaves=3, seed=102)
        speck = _fbm_2d(h, w, 48, 48, octaves=2, seed=103)
        mix = 0.50 * macro + 0.35 * blades + 0.15 * speck
        rgb = _mix_colors(mix, (0.20, 0.44, 0.18), (0.40, 0.66, 0.25))
        # Tiny sunlit golden-clover highlights
        clover = (speck > 0.82).astype(np.float32)[:, :, None] * 0.22
        rgb = rgb * (1.0 - clover) + np.array([0.65, 0.80, 0.34], dtype=np.float32)[None, None, :] * clover
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(blades, 1.4), is_color=False)

    elif kind in ('foliage_emerald', 'foliage_olive', 'foliage_blossom'):
        blobs = _fbm_2d(h, w, 12, 12, octaves=3, seed=111)
        micro = _fbm_2d(h, w, 32, 32, octaves=2, seed=112)
        pat = 0.65 * blobs + 0.35 * micro
        if kind == 'foliage_emerald':
            rgb = _mix_colors(pat, (0.14, 0.38, 0.17), (0.34, 0.64, 0.24))
        elif kind == 'foliage_olive':
            rgb = _mix_colors(pat, (0.24, 0.46, 0.18), (0.48, 0.70, 0.28))
        else:
            rgb = _mix_colors(pat, (0.82, 0.42, 0.50), (0.97, 0.76, 0.80))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(pat, 1.6), is_color=False)

    elif kind == 'bark_stylized':
        furrows = _fbm_2d(h, w, 4, 24, octaves=4, seed=121)
        rgb = _mix_colors(furrows, (0.24, 0.15, 0.09), (0.46, 0.31, 0.20))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(furrows, 2.4), is_color=False)

    elif kind in ('stone_limestone', 'stone_slate'):
        n1 = _fbm_2d(h, w, 6, 6, octaves=4, seed=131)
        n2 = _fbm_2d(h, w, 24, 24, octaves=2, seed=132)
        gx = np.minimum(np.mod(x * 3.0, 1.0), 1.0 - np.mod(x * 3.0, 1.0))
        row = np.floor(y * 3.0)
        sx = np.mod(x * 3.0 + (row % 2) * 0.5, 1.0)
        gx = np.minimum(sx, 1.0 - sx)
        gy = np.minimum(np.mod(y * 3.0, 1.0), 1.0 - np.mod(y * 3.0, 1.0))
        mortar = np.clip(np.minimum(gx, gy) / 0.04, 0.0, 1.0)
        tile_var = ((np.floor(x * 3.0 + (row % 2) * 0.5) * 7.0 + row * 13.0) % 5.0) / 5.0 * 0.14 - 0.07
        pat = 0.65 * n1 + 0.35 * n2 + tile_var
        if kind == 'stone_limestone':
            rgb = _mix_colors(pat, (0.64, 0.60, 0.54), (0.82, 0.78, 0.71))
        else:
            rgb = _mix_colors(pat, (0.24, 0.28, 0.35), (0.38, 0.43, 0.51))
        rgb *= (0.65 + 0.35 * mortar[:, :, None])
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(mortar * 0.65 + n2 * 0.35, 2.2), is_color=False)

    elif kind == 'terrazzo_market':
        # Clean bright warm terrazzo commercial supermarket porcelain tiles
        n1 = _fbm_2d(h, w, 8, 8, octaves=3, seed=141)
        fleck = _fbm_2d(h, w, 40, 40, octaves=2, seed=142)
        gx = np.minimum(np.mod(x * 2.0, 1.0), 1.0 - np.mod(x * 2.0, 1.0))
        gy = np.minimum(np.mod(y * 2.0, 1.0), 1.0 - np.mod(y * 2.0, 1.0))
        grout = np.clip(np.minimum(gx, gy) / 0.025, 0.0, 1.0)
        rgb = _mix_colors(n1 * 0.4, (0.76, 0.78, 0.80), (0.85, 0.86, 0.87))
        chip_a = (fleck > 0.78).astype(np.float32)[:, :, None] * 0.45
        chip_b = (fleck < 0.22).astype(np.float32)[:, :, None] * 0.35
        rgb = rgb * (1.0 - chip_a) + np.array([0.62, 0.56, 0.48], dtype=np.float32)[None, None, :] * chip_a
        rgb = rgb * (1.0 - chip_b) + np.array([0.48, 0.55, 0.62], dtype=np.float32)[None, None, :] * chip_b
        rgb *= (0.78 + 0.22 * grout[:, :, None])
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(grout * 0.8 + n1 * 0.2, 1.2), is_color=False)

    elif kind == 'scifi_deck':
        # Aerospace titanium deck plates with recessed panel lines & subtle brushed grain
        brush = _fbm_2d(h, w, 6, 48, octaves=3, seed=151)
        gx = np.minimum(np.mod(x * 2.0, 1.0), 1.0 - np.mod(x * 2.0, 1.0))
        gy = np.minimum(np.mod(y * 2.0, 1.0), 1.0 - np.mod(y * 2.0, 1.0))
        seam = np.clip(np.minimum(gx, gy) / 0.032, 0.0, 1.0)
        # Corner tech accent trim
        corner = ((gx < 0.12) & (gy < 0.12)).astype(np.float32) * 0.18
        rgb = _mix_colors(brush * 0.55 + corner, (0.20, 0.24, 0.32), (0.34, 0.40, 0.50))
        rgb *= (0.58 + 0.42 * seam[:, :, None])
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(seam * 0.75 + brush * 0.25, 2.2), is_color=False)

    elif kind == 'terracotta':
        n1 = _fbm_2d(h, w, 8, 8, octaves=4, seed=161)
        rgb = _mix_colors(n1, (0.58, 0.28, 0.16), (0.78, 0.42, 0.24))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(n1, 1.5), is_color=False)

    elif kind == 'leather_cognac':
        pebble = _fbm_2d(h, w, 28, 28, octaves=3, seed=171)
        macro = _fbm_2d(h, w, 5, 5, octaves=2, seed=172)
        pat = 0.55 * macro + 0.45 * pebble
        rgb = _mix_colors(pat, (0.44, 0.22, 0.10), (0.68, 0.37, 0.18))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(pebble, 1.6), is_color=False)

    elif kind == 'wicker':
        # Woven willow basket weave
        u = np.mod(x * 12.0, 1.0)
        v = np.mod(y * 12.0, 1.0)
        parity = (np.floor(x * 12.0) + np.floor(y * 12.0)) % 2
        ridge = np.where(parity == 0, np.sin(u * math.pi), np.sin(v * math.pi))
        rgb = _mix_colors(ridge, (0.48, 0.31, 0.16), (0.80, 0.61, 0.36))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(ridge, 2.4), is_color=False)

    elif kind == 'turf_stadium':
        blades = _fbm_2d(h, w, 24, 24, octaves=3, seed=181)
        macro = _fbm_2d(h, w, 4, 4, octaves=2, seed=182)
        rgb = _mix_colors(0.6 * blades + 0.4 * macro, (0.14, 0.42, 0.17), (0.28, 0.58, 0.24))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)
        normal_img = _register_image(normal_name, _height_to_normal(blades, 1.2), is_color=False)

    else:
        n1 = _fbm_2d(h, w, 8, 8, octaves=3, seed=199)
        rgb = _mix_colors(n1, (0.72, 0.72, 0.72), (0.85, 0.85, 0.85))
        albedo_img = _register_image(albedo_name, _to_rgba(rgb), is_color=True)

    return albedo_img, normal_img


def attach_pbr_textures_to_material(mat, texture_kind, uv_scale=(1.0, 1.0), normal_strength=0.45):
    """Wires seamless procedural Albedo + Normal Map into a Principled BSDF material."""
    if not mat or not mat.use_nodes or not texture_kind:
        return mat
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    if not bsdf:
        return mat

    # Avoid duplicating texture nodes if already wired
    if any(n.type == 'TEX_IMAGE' for n in tree.nodes):
        return mat

    albedo_img, normal_img = get_procedural_texture_set(texture_kind)

    tex_coord = tree.nodes.new('ShaderNodeTexCoord')
    mapping = tree.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (uv_scale[0], uv_scale[1], 1.0)
    tree.links.new(tex_coord.outputs['UV'], mapping.inputs['Vector'])

    tex_col = tree.nodes.new('ShaderNodeTexImage')
    tex_col.image = albedo_img
    tree.links.new(mapping.outputs['Vector'], tex_col.inputs['Vector'])
    tree.links.new(tex_col.outputs['Color'], bsdf.inputs['Base Color'])

    if normal_img is not None and 'Normal' in bsdf.inputs:
        tex_nrm = tree.nodes.new('ShaderNodeTexImage')
        tex_nrm.image = normal_img
        nrm_map = tree.nodes.new('ShaderNodeNormalMap')
        nrm_map.inputs['Strength'].default_value = normal_strength
        tree.links.new(mapping.outputs['Vector'], tex_nrm.inputs['Vector'])
        tree.links.new(tex_nrm.outputs['Color'], nrm_map.inputs['Color'])
        tree.links.new(nrm_map.outputs['Normal'], bsdf.inputs['Normal'])

    return mat
