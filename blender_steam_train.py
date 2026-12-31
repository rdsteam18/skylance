"""
Silverton #100 Vintage Steam Train — Editable Mechanical Assembly for Blender (3.6 / 4.x / 5.x)
==================================================================================================
Reconstructs the Silverton R.R. Co. #100 vintage American steam locomotive & tender from the
supplied drawing/reference video as a clean hierarchy of named, independently editable objects.

Key Features
------------
- Controllable detail budget via `DETAIL_PRESET` ("LOW" | "MEDIUM" | "HIGH")
- Material switch: `MATERIAL_MODE = "CLAY"` (matches reference study) or `"VINTAGE_METAL"` (PBR)
- Real 3D extruded typography for smokebox numberplate ("100") and tender sides ("SILVERTON R.R. CO.")
- True mechanical grouping mirroring Outliner organization:
    * 01_Track_Base       (I-rails, sleepers, spikes, studio ground)
    * 02_Chassis_Frame    (bar frames, buffer beam, V-slatted cowcatcher/pilot, running boards, steps)
    * 03_Wheels_Axles     (pilot axle, 3 coupled spoked driver axles w/ crescent counterweights,
                           trailing axle, twin 2-axle tender bogies)
    * 04_Suspension       (horn guides, journal boxes, semi-elliptic leaf springs, saddles, pins,
                           equalizer bars)
    * 05_Cylinders_Rods   (steam cylinders, valve chests, slide bars, crossheads, main/coupling/
                           valve rods, brake shoes)
    * 06_Boiler_Fittings  (smokebox, door, headlamp, diamond spark-arrester stack, riveted boiler
                           barrel, boiler bands, bell + yoke, sand dome, tiered steam dome, safety
                           valves, sand pipes, handrails)
    * 07_Cab_Panels       (cab walls, recessed window frames, arched overhanging roof, floor,
                           firebox backhead, grab irons)
    * 08_Tender           (flared-lip tender tank, coal bunker, "SILVERTON R.R. CO." lettering,
                           rear ladder, knuckle coupler)
- Optional clean GLB import slot empties (`GLB_Slot_*`) with procedural fallbacks intact.
- Safe Blender 3.6 / 4.x / 5.x API compatibility (handles Principled BSDF sockets, bevels, & text).

How to Run in Blender
---------------------
1. Open Blender -> Scripting workspace -> Open `blender_steam_train.py` -> Run Script.
   OR headless CLI:
     blender --background --python blender_steam_train.py -- --save out/silverton_100.blend
     blender --background --python blender_steam_train.py -- --export out/silverton_100.glb
     blender --background --python blender_steam_train.py -- --detail HIGH --materials VINTAGE_METAL
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector


# =============================================================================
# USER-CONTROLLABLE CONFIGURATION & DETAIL BUDGET
# =============================================================================

DETAIL_PRESET = "MEDIUM"       # "LOW" | "MEDIUM" | "HIGH"
MATERIAL_MODE = "CLAY"         # "CLAY" (matches video study) | "VINTAGE_METAL" (painted PBR)
CLEAR_SCENE = True             # Clear default cube/light/camera on run
INCLUDE_TRACK = True           # Build steel rails + wooden sleepers + ground
INCLUDE_RIVETS = True          # Toggle rivet bands on boiler & tender
ANIMATE_WHEELS = False         # True = add 120-frame looping wheel/rod rotation keyframes
LOCO_NUMBER = "100"
TENDER_LABEL = "SILVERTON R.R. CO."

DETAIL_BUDGETS = {
    "LOW": {
        "cyl_segs": 16,
        "wheel_segs": 20,
        "spoke_count": 8,
        "dome_segs": 16,
        "bevel_segs": 1,
        "rivet_stride": 3,
        "pipe_segs": 8,
        "tie_count": 20,
        "spring_leaves": 3,
        "pilot_slats": 10,
    },
    "MEDIUM": {
        "cyl_segs": 28,
        "wheel_segs": 32,
        "spoke_count": 12,
        "dome_segs": 28,
        "bevel_segs": 2,
        "rivet_stride": 2,
        "pipe_segs": 12,
        "tie_count": 32,
        "spring_leaves": 5,
        "pilot_slats": 14,
    },
    "HIGH": {
        "cyl_segs": 48,
        "wheel_segs": 48,
        "spoke_count": 14,
        "dome_segs": 44,
        "bevel_segs": 3,
        "rivet_stride": 1,
        "pipe_segs": 16,
        "tie_count": 40,
        "spring_leaves": 6,
        "pilot_slats": 18,
    },
}

# Coordinate convention (meters, Blender Z-up, +X = forward toward pilot/cowcatcher)
GAUGE = 1.067                  # Classic 3 ft 6 in / narrow-gauge proportion matching drawing
RAIL_TOP_Z = 0.22              # Top surface of steel rails above ground (z=0)
HALF_GAUGE = GAUGE * 0.5
FRAME_HALF_Y = HALF_GAUGE - 0.12
WHEEL_OUT_Y = HALF_GAUGE
BOILER_CENTER_Z = RAIL_TOP_Z + 1.98
BOILER_RADIUS = 0.72
SMOKEBOX_X0 = 2.05
SMOKEBOX_X1 = 3.55
BOILER_X0 = -1.65
BOILER_X1 = 2.05

DRIVER_RADIUS = 0.62
DRIVER_XS = [1.45, 0.05, -1.35]       # 3 coupled driving axles
PILOT_AXLE_X = 3.15
PILOT_RADIUS = 0.36
TRAILING_AXLE_X = -2.75
TRAILING_RADIUS = 0.38
TENDER_X_CENTER = -6.15
TENDER_LENGTH = 4.60
TENDER_WIDTH = 2.18
TENDER_BOGIE_XS = [-4.95, -7.35]
TENDER_WHEEL_RADIUS = 0.36
TENDER_AXLE_SPREAD = 0.62


# =============================================================================
# CLI ARG PARSING (OPTIONAL)
# =============================================================================

def parse_cli_args():
    opts = {"save": None, "export": None, "detail": DETAIL_PRESET, "materials": MATERIAL_MODE}
    if "--" not in sys.argv:
        return opts
    args = sys.argv[sys.argv.index("--") + 1 :]
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--save" and i + 1 < len(args):
            opts["save"] = args[i + 1]
            i += 2
        elif a == "--export" and i + 1 < len(args):
            opts["export"] = args[i + 1]
            i += 2
        elif a == "--detail" and i + 1 < len(args):
            val = args[i + 1].upper()
            if val in DETAIL_BUDGETS:
                opts["detail"] = val
            i += 2
        elif a == "--materials" and i + 1 < len(args):
            val = args[i + 1].upper()
            if val in ("CLAY", "VINTAGE_METAL"):
                opts["materials"] = val
            i += 2
        else:
            i += 1
    return opts


# =============================================================================
# BLENDER SCENE, COLLECTION & MATERIAL HELPERS
# =============================================================================

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        target = parent if parent is not None else bpy.context.scene.collection
        target.children.link(col)
    return col


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_bsdf_input(bsdf, names, value):
    if isinstance(names, str):
        names = (names,)
    for n in names:
        sock = bsdf.inputs.get(n)
        if sock is not None:
            sock.default_value = value
            return sock
    return None


def make_material(name, color, metallic=0.0, roughness=0.55, coat=0.0):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    set_bsdf_input(bsdf, "Base Color", (*color, 1.0))
    set_bsdf_input(bsdf, "Metallic", metallic)
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, ("Coat Weight", "Clearcoat"), coat)
    return mat


def build_material_palette(mode):
    if mode == "CLAY":
        # Clean neutral gunmetal clay look matching the Blender reference video
        return {
            "boiler": make_material("Mat_Clay_Boiler", (0.28, 0.29, 0.31), 0.15, 0.58),
            "iron": make_material("Mat_Clay_Iron", (0.21, 0.22, 0.24), 0.20, 0.62),
            "steel": make_material("Mat_Clay_Steel", (0.50, 0.52, 0.55), 0.35, 0.42),
            "brass": make_material("Mat_Clay_Brass", (0.44, 0.43, 0.40), 0.28, 0.48),
            "cab": make_material("Mat_Clay_Cab", (0.25, 0.26, 0.28), 0.10, 0.66),
            "wood": make_material("Mat_Clay_Wood", (0.22, 0.21, 0.20), 0.0, 0.80),
            "coal": make_material("Mat_Clay_Coal", (0.09, 0.09, 0.10), 0.0, 0.88),
            "glass": make_material("Mat_Clay_Glass", (0.62, 0.66, 0.70), 0.0, 0.18, coat=0.6),
            "label": make_material("Mat_Clay_Label", (0.72, 0.72, 0.70), 0.10, 0.45),
            "ground": make_material("Mat_Studio_Ground", (0.26, 0.27, 0.28), 0.0, 0.86),
        }
    return {
        "boiler": make_material("Mat_Iron_Boiler", (0.09, 0.10, 0.12), 0.82, 0.38),
        "iron": make_material("Mat_Cast_Iron", (0.12, 0.12, 0.14), 0.78, 0.46),
        "steel": make_material("Mat_Machined_Steel", (0.76, 0.78, 0.82), 0.96, 0.20),
        "brass": make_material("Mat_Aged_Brass", (0.82, 0.62, 0.22), 0.92, 0.26, coat=0.25),
        "cab": make_material("Mat_Cab_Green", (0.12, 0.22, 0.16), 0.18, 0.44, coat=0.35),
        "wood": make_material("Mat_Aged_Timber", (0.24, 0.15, 0.09), 0.0, 0.78),
        "coal": make_material("Mat_Anthracite_Coal", (0.04, 0.04, 0.05), 0.12, 0.68),
        "glass": make_material("Mat_Lamp_Glass", (0.98, 0.86, 0.62), 0.0, 0.08, coat=1.0),
        "label": make_material("Mat_Gold_Leaf", (0.92, 0.76, 0.34), 0.88, 0.28),
        "ground": make_material("Mat_Studio_Ground", (0.22, 0.23, 0.24), 0.0, 0.86),
    }


# =============================================================================
# PRIMITIVE GEOMETRY BUILDERS (NO DEPRECATED API CALLS)
# =============================================================================

def assign_mat(obj, mat):
    if mat is None:
        return
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def set_smooth(obj, smooth=True):
    mesh = obj.data
    if not hasattr(mesh, "polygons"):
        return
    vals = [smooth] * len(mesh.polygons)
    mesh.polygons.foreach_set("use_smooth", vals)
    mesh.update()


def add_bevel_mod(obj, width=0.01, segs=1):
    if segs <= 0:
        return
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segs
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32.0)


def make_box(name, size, loc, col, mat, parent=None, rot=(0.0, 0.0, 0.0), bevel=0.0, bevel_segs=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign_mat(obj, mat)
    if bevel > 0.0:
        add_bevel_mod(obj, bevel, bevel_segs)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_cyl(
    name,
    radius,
    depth,
    loc,
    col,
    mat,
    segs=24,
    rot=(0.0, 0.0, 0.0),
    parent=None,
    smooth=True,
):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    assign_mat(obj, mat)
    set_smooth(obj, smooth)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_cone(
    name,
    r1,
    r2,
    depth,
    loc,
    col,
    mat,
    segs=24,
    rot=(0.0, 0.0, 0.0),
    parent=None,
    smooth=True,
):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    assign_mat(obj, mat)
    set_smooth(obj, smooth)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_lathe(name, profile_rz, loc, col, mat, segs=28, parent=None, close_caps=True, smooth=True):
    """Builds a revolved solid from [(radius, z_local), ...] around local Z axis."""
    verts = []
    faces = []
    rings = len(profile_rz)
    for r, z in profile_rz:
        for s in range(segs):
            ang = (s / segs) * math.tau
            verts.append((math.cos(ang) * r, math.sin(ang) * r, z))

    for i in range(rings - 1):
        base_a = i * segs
        base_b = (i + 1) * segs
        for s in range(segs):
            sn = (s + 1) % segs
            faces.append((base_a + s, base_a + sn, base_b + sn, base_b + s))

    if close_caps and profile_rz[0][0] > 1e-4:
        c0 = len(verts)
        verts.append((0.0, 0.0, profile_rz[0][1]))
        for s in range(segs):
            sn = (s + 1) % segs
            faces.append((c0, sn, s))
    if close_caps and profile_rz[-1][0] > 1e-4:
        c1 = len(verts)
        verts.append((0.0, 0.0, profile_rz[-1][1]))
        top = (rings - 1) * segs
        for s in range(segs):
            sn = (s + 1) % segs
            faces.append((c1, top + s, top + sn))

    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    assign_mat(obj, mat)
    set_smooth(obj, smooth)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_tube_curve(name, points, radius, col, mat, res=6, bevel_res=4, parent=None):
    curve_data = bpy.data.curves.new(name=name + "_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.resolution_u = res
    spline = curve_data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for idx, p in enumerate(points):
        spline.points[idx].co = (p[0], p[1], p[2], 1.0)
    obj = bpy.data.objects.new(name, curve_data)
    assign_mat(obj, mat)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_text_obj(name, body, size, extrude, loc, rot, col, mat, parent=None):
    tdata = bpy.data.curves.new(name=name + "_Txt", type="FONT")
    tdata.body = body
    tdata.size = size
    tdata.extrude = extrude
    tdata.align_x = "CENTER"
    tdata.align_y = "CENTER"
    tdata.space_character = 1.08
    obj = bpy.data.objects.new(name, tdata)
    obj.location = loc
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    link_to_collection(obj, col)
    if parent:
        obj.parent = parent
    return obj


def make_empty(name, loc, col, parent=None, display_size=0.35):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = "PLAIN_AXES"
    emp.empty_display_size = display_size
    emp.location = loc
    link_to_collection(emp, col)
    if parent:
        emp.parent = parent
    return emp


def join_objects(objs, name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


# =============================================================================
# 1. TRACK BASE & STUDIO GROUND
# =============================================================================

def build_track_base(col, mats, budget):
    make_box("Studio_Ground", (46.0, 46.0, 0.08), (-2.0, 0.0, -0.04), col, mats["ground"])

    track_x0 = -10.5
    track_x1 = 6.2
    track_len = track_x1 - track_x0
    track_xc = (track_x0 + track_x1) * 0.5

    # Wooden sleepers / cross-ties
    ties = budget["tie_count"]
    for i in range(ties):
        tx = track_x0 + (i / max(1, ties - 1)) * track_len
        make_box(f"Tie_{i:02d}", (0.20, GAUGE + 0.92, 0.11), (tx, 0.0, 0.055), col, mats["wood"], bevel=0.008, bevel_segs=1)

    # Left & Right Vignoles steel rails (foot + web + head)
    for side, y in (("L", HALF_GAUGE), ("R", -HALF_GAUGE)):
        foot = make_box(f"Rail_{side}_Foot", (track_len, 0.11, 0.025), (track_xc, y, 0.122), col, mats["steel"])
        web = make_box(f"Rail_{side}_Web", (track_len, 0.026, 0.072), (track_xc, y, 0.168), col, mats["steel"])
        head = make_box(f"Rail_{side}_Head", (track_len, 0.062, 0.032), (track_xc, y, RAIL_TOP_Z - 0.016), col, mats["steel"], bevel=0.006, bevel_segs=1)
        join_objects([foot, web, head], f"Rail_{side}")


# =============================================================================
# 2. CHASSIS FRAME, COWCATCHER/PILOT & RUNNING BOARDS
# =============================================================================

def build_chassis_frame(col, mats, budget, root):
    for side, sy in (("L", 1), ("R", -1)):
        fy = sy * FRAME_HALF_Y
        make_box(f"Main_Frame_{side}", (6.85, 0.09, 0.58), (0.20, fy, RAIL_TOP_Z + 0.72), col, mats["iron"], parent=root, bevel=0.012, bevel_segs=budget["bevel_segs"])
        # Running boards stepping cleanly along boiler flank
        make_box(f"Running_Board_{side}", (3.95, 0.42, 0.055), (0.55, sy * (HALF_GAUGE + 0.40), RAIL_TOP_Z + 1.38), col, mats["iron"], parent=root, bevel=0.008, bevel_segs=1)
        make_box(f"Running_Board_Trim_{side}", (3.95, 0.03, 0.075), (0.55, sy * (HALF_GAUGE + 0.61), RAIL_TOP_Z + 1.375), col, mats["steel"], parent=root)
        # Rear cab boarding steps
        for st in range(2):
            make_box(f"Cab_Step_{side}_{st+1}", (0.28, 0.30, 0.045), (-3.15, sy * (HALF_GAUGE + 0.46), RAIL_TOP_Z + 0.58 + st * 0.34), col, mats["iron"], parent=root)

    # Heavy timber & iron front buffer beam
    make_box("Buffer_Beam_Front", (0.34, 2.38, 0.30), (3.76, 0.0, RAIL_TOP_Z + 0.72), col, mats["wood"], parent=root, bevel=0.018, bevel_segs=budget["bevel_segs"])
    make_box("Buffer_Plate_Front", (0.04, 2.42, 0.10), (3.93, 0.0, RAIL_TOP_Z + 0.72), col, mats["iron"], parent=root)
    make_box("Front_Coupler_Pocket", (0.32, 0.30, 0.24), (4.02, 0.0, RAIL_TOP_Z + 0.68), col, mats["steel"], parent=root, bevel=0.01, bevel_segs=1)

    # V-shaped slatted Cowcatcher / Pilot (prominent in 00:00, 00:05, 00:31)
    pilot_x0 = 3.68
    pilot_tip_x = 5.05
    pilot_z0 = RAIL_TOP_Z + 0.12
    pilot_z1 = RAIL_TOP_Z + 0.68
    pilot_half_y = 1.06

    pilot_parts = []
    # Base V-beam & top cross bar
    pilot_parts.append(make_box("Pilot_Bar_Top", (0.10, pilot_half_y * 2.0, 0.09), (pilot_x0 + 0.12, 0.0, pilot_z1), col, mats["iron"]))
    for sy in (-1, 1):
        v_len = math.hypot(pilot_tip_x - pilot_x0, pilot_half_y)
        v_ang = math.atan2(-sy * pilot_half_y, pilot_tip_x - pilot_x0)
        pilot_parts.append(make_box("Pilot_Base_Beam", (v_len, 0.10, 0.08), ((pilot_x0 + pilot_tip_x) * 0.5, sy * pilot_half_y * 0.5, pilot_z0), col, mats["iron"], rot=(0.0, 0.0, v_ang)))

    # Angled pilot slats meeting nose edge cleanly
    slat_n = budget["pilot_slats"]
    for i in range(slat_n + 1):
        t = i / slat_n
        y_base = (t * 2.0 - 1.0) * pilot_half_y
        x_base = pilot_tip_x - abs(y_base / pilot_half_y) * (pilot_tip_x - pilot_x0)
        y_top = y_base * 0.90
        x_top = pilot_x0 + 0.12
        dx = x_top - x_base
        dy = y_top - y_base
        dz = pilot_z1 - pilot_z0
        s_len = math.sqrt(dx * dx + dy * dy + dz * dz)
        slat = make_box(
            f"Pilot_Slat_{i:02d}",
            (0.055, 0.045, s_len),
            ((x_base + x_top) * 0.5, (y_base + y_top) * 0.5, (pilot_z0 + pilot_z1) * 0.5),
            col,
            mats["iron"],
        )
        vec = Vector((dx, dy, dz)).normalized()
        slat.rotation_mode = "QUATERNION"
        slat.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(vec)
        slat.rotation_mode = "XYZ"
        pilot_parts.append(slat)

    pilot_obj = join_objects(pilot_parts, "Pilot_Cowcatcher")
    pilot_obj.parent = root


# =============================================================================
# 3. WHEELS & AXLES (SPOKED + COUNTERWEIGHTS + FLANGED STEEL TIRES)
# =============================================================================

def build_spoked_wheel(name, x, y, radius, col, mats, budget, parent, is_driver=True, side_sign=1):
    """Builds a flanged spoked locomotive wheel oriented with axle along Y."""
    w_segs = budget["wheel_segs"]
    # Keep a neutral (0,0,0) rotation root object first so join_objects yields clean Euler axes
    hub = make_cyl(f"{name}_Hub", radius * 0.27, 0.15, (0, 0, 0), col, mats["iron"], segs=16, rot=(math.pi * 0.5, 0, 0))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    parts = [hub]

    # Flanged steel outer tire — tread centered over rail, 5mm inner flangeway clearance
    tire_profile = [
        (radius - 0.055, -0.068),
        (radius, -0.068),
        (radius, 0.028),
        (radius + 0.036, 0.036),   # Inner rail flange (clears rail inner face at HALF_GAUGE - 0.031)
        (radius + 0.036, 0.058),
        (radius - 0.055, 0.058),
        (radius - 0.055, -0.068),
    ]
    tire = make_lathe(f"{name}_Tire", tire_profile, (0, 0, 0), col, mats["steel"], segs=w_segs, close_caps=False)
    tire.rotation_euler = (math.pi * 0.5 * side_sign, 0.0, 0.0)
    parts.append(tire)

    # Inner iron rim
    rim_profile = [
        (radius - 0.11, -0.058),
        (radius - 0.052, -0.058),
        (radius - 0.052, 0.058),
        (radius - 0.11, 0.058),
        (radius - 0.11, -0.058),
    ]
    rim = make_lathe(f"{name}_Rim", rim_profile, (0, 0, 0), col, mats["iron"], segs=w_segs, close_caps=False)
    rim.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    parts.append(rim)

    # Radial spokes
    spokes = budget["spoke_count"] if is_driver else max(6, budget["spoke_count"] - 4)
    for s in range(spokes):
        ang = (s / spokes) * math.tau
        sr = radius * 0.54
        spoke = make_box(
            f"{name}_Spoke_{s}",
            (radius * 0.68, 0.048, 0.042 if is_driver else 0.032),
            (math.cos(ang) * sr, 0.0, math.sin(ang) * sr),
            col,
            mats["iron"],
            rot=(0.0, -ang, 0.0),
        )
        parts.append(spoke)

    # Crescent counterweight & crankpin boss/pin on driving wheels
    if is_driver:
        for k in range(5):
            ang = math.radians(65 + k * 12.5)
            cw = make_box(
                f"{name}_CW_{k}",
                (0.14, 0.105, 0.16),
                (math.cos(ang) * (radius - 0.15), 0.0, math.sin(ang) * (radius - 0.15)),
                col,
                mats["iron"],
                rot=(0.0, -ang, 0.0),
            )
            parts.append(cw)
        # Crankpin boss + protruding steel crankpin reaching the coupling & main rods
        boss = make_cyl(f"{name}_CrankBoss", 0.085, 0.16, (0.0, side_sign * 0.02, -radius * 0.45), col, mats["iron"], segs=14, rot=(math.pi * 0.5, 0, 0))
        pin = make_cyl(f"{name}_CrankPin", 0.044, 0.24, (0.0, side_sign * 0.13, -radius * 0.45), col, mats["steel"], segs=14, rot=(math.pi * 0.5, 0, 0))
        parts.extend([boss, pin])

    wheel = join_objects(parts, name)
    wheel.location = (x, y, RAIL_TOP_Z + radius)
    wheel.parent = parent
    return wheel


def build_wheels_and_axles(col, mats, budget, root):
    animated_wheels = []

    # Front pilot pony axle
    z_p = RAIL_TOP_Z + PILOT_RADIUS
    make_cyl("Axle_Pilot", 0.068, GAUGE + 0.16, (PILOT_AXLE_X, 0.0, z_p), col, mats["steel"], segs=16, rot=(math.pi * 0.5, 0, 0), parent=root)
    animated_wheels.append(build_spoked_wheel("Wheel_Pilot_L", PILOT_AXLE_X, WHEEL_OUT_Y, PILOT_RADIUS, col, mats, budget, root, False, 1))
    animated_wheels.append(build_spoked_wheel("Wheel_Pilot_R", PILOT_AXLE_X, -WHEEL_OUT_Y, PILOT_RADIUS, col, mats, budget, root, False, -1))

    # 3 coupled driving axles
    for idx, dx in enumerate(DRIVER_XS, start=1):
        zd = RAIL_TOP_Z + DRIVER_RADIUS
        make_cyl(f"Axle_Driver_{idx}", 0.092, GAUGE + 0.24, (dx, 0.0, zd), col, mats["steel"], segs=20, rot=(math.pi * 0.5, 0, 0), parent=root)
        wl = build_spoked_wheel(f"Wheel_Driver_{idx}_L", dx, WHEEL_OUT_Y, DRIVER_RADIUS, col, mats, budget, root, True, 1)
        wr = build_spoked_wheel(f"Wheel_Driver_{idx}_R", dx, -WHEEL_OUT_Y, DRIVER_RADIUS, col, mats, budget, root, True, -1)
        animated_wheels.extend([wl, wr])

    # Trailing axle beneath cab
    zt = RAIL_TOP_Z + TRAILING_RADIUS
    make_cyl("Axle_Trailing", 0.070, GAUGE + 0.16, (TRAILING_AXLE_X, 0.0, zt), col, mats["steel"], segs=16, rot=(math.pi * 0.5, 0, 0), parent=root)
    animated_wheels.append(build_spoked_wheel("Wheel_Trailing_L", TRAILING_AXLE_X, WHEEL_OUT_Y, TRAILING_RADIUS, col, mats, budget, root, False, 1))
    animated_wheels.append(build_spoked_wheel("Wheel_Trailing_R", TRAILING_AXLE_X, -WHEEL_OUT_Y, TRAILING_RADIUS, col, mats, budget, root, False, -1))

    # Tender twin 2-axle bogie wheelsets (8 wheels total)
    for b_idx, bx in enumerate(TENDER_BOGIE_XS, start=1):
        for a_idx, off in enumerate((-TENDER_AXLE_SPREAD, TENDER_AXLE_SPREAD), start=1):
            ax = bx + off
            zw = RAIL_TOP_Z + TENDER_WHEEL_RADIUS
            make_cyl(f"Tender_Bogie{b_idx}_Axle_{a_idx}", 0.068, GAUGE + 0.16, (ax, 0.0, zw), col, mats["steel"], segs=14, rot=(math.pi * 0.5, 0, 0), parent=root)
            wl = build_spoked_wheel(f"Tender_Bogie{b_idx}_Wheel_{a_idx}_L", ax, WHEEL_OUT_Y, TENDER_WHEEL_RADIUS, col, mats, budget, root, False, 1)
            wr = build_spoked_wheel(f"Tender_Bogie{b_idx}_Wheel_{a_idx}_R", ax, -WHEEL_OUT_Y, TENDER_WHEEL_RADIUS, col, mats, budget, root, False, -1)
            animated_wheels.extend([wl, wr])

    return animated_wheels


# =============================================================================
# 4. SUSPENSION (HORN GUIDES, JOURNAL BOXES, LEAF SPRINGS, HANGERS)
# =============================================================================

def build_leaf_spring(name, x, y, z, length, leaves, col, mats, parent):
    parts = []
    for i in range(leaves):
        lf_len = length * (1.0 - i * 0.16)
        lf_z = i * 0.026
        parts.append(make_box(f"{name}_Leaf_{i}", (lf_len, 0.09, 0.022), (0, 0, lf_z), col, mats["iron"]))
    # Center saddle buckle
    parts.append(make_box(f"{name}_Buckle", (0.14, 0.125, leaves * 0.026 + 0.04), (0, 0, (leaves - 1) * 0.013), col, mats["steel"]))
    spr = join_objects(parts, name)
    spr.location = (x, y, z)
    spr.parent = parent
    return spr


def build_suspension(col, mats, budget, root):
    for side, sy in (("L", 1), ("R", -1)):
        ay = sy * (FRAME_HALF_Y + 0.06)
        for idx, dx in enumerate(DRIVER_XS, start=1):
            zd = RAIL_TOP_Z + DRIVER_RADIUS
            # Twin horn guides framing the journal box (matching Outliner naming!)
            make_box(f"Driver_{idx}_horn_guide_fwd_{side}", (0.09, 0.12, 0.56), (dx + 0.18, ay, zd + 0.06), col, mats["iron"], parent=root)
            make_box(f"Driver_{idx}_horn_guide_rear_{side}", (0.09, 0.12, 0.56), (dx - 0.18, ay, zd + 0.06), col, mats["iron"], parent=root)
            make_box(f"Driver_{idx}_journal_box_{side}", (0.26, 0.18, 0.24), (dx, ay, zd), col, mats["iron"], parent=root, bevel=0.01, bevel_segs=1)
            make_box(f"Driver_{idx}_suspension_saddle_{side}", (0.18, 0.14, 0.12), (dx, ay, zd + 0.22), col, mats["steel"], parent=root)
            build_leaf_spring(f"Driver_{idx}_leaf_spring_{side}", dx, ay, zd + 0.34, 0.86, budget["spring_leaves"], col, mats, root)
            for h_idx, hx in enumerate((-0.40, 0.40), start=1):
                make_cyl(f"Driver_{idx}_hanger_pin_{h_idx}_{side}", 0.024, 0.15, (dx + hx, ay, zd + 0.32), col, mats["steel"], segs=10, rot=(math.pi * 0.5, 0, 0), parent=root)

        # Equalizer bars connecting driver springs
        for e_idx in range(len(DRIVER_XS) - 1):
            x_mid = (DRIVER_XS[e_idx] + DRIVER_XS[e_idx + 1]) * 0.5
            span = abs(DRIVER_XS[e_idx] - DRIVER_XS[e_idx + 1]) * 0.52
            make_box(f"Equalizer_Bar_{e_idx+1}_{side}", (span, 0.055, 0.08), (x_mid, ay, RAIL_TOP_Z + DRIVER_RADIUS + 0.26), col, mats["steel"], parent=root)


# =============================================================================
# 5. CYLINDERS, CROSSHEADS, RODS & BRAKE SHOES
# =============================================================================

def build_cylinders_and_rods(col, mats, budget, root):
    animated_rods = []
    cyl_x = 2.65
    zd = RAIL_TOP_Z + DRIVER_RADIUS
    crank_r = DRIVER_RADIUS * 0.45

    for side, sy in (("L", 1), ("R", -1)):
        cy = sy * (HALF_GAUGE + 0.32)
        # Main steam cylinder & upper cylindrical valve chest
        make_cyl(f"Cylinder_{side}", 0.30, 0.96, (cyl_x, cy, zd + 0.02), col, mats["iron"], segs=budget["cyl_segs"], rot=(0, math.pi * 0.5, 0), parent=root)
        make_cyl(f"Cylinder_Cap_Fwd_{side}", 0.325, 0.07, (cyl_x + 0.49, cy, zd + 0.02), col, mats["steel"], segs=budget["cyl_segs"], rot=(0, math.pi * 0.5, 0), parent=root)
        make_cyl(f"Valve_Chest_{side}", 0.16, 0.72, (cyl_x, cy, zd + 0.41), col, mats["iron"], segs=20, rot=(0, math.pi * 0.5, 0), parent=root)

        # Twin crosshead slide bars
        for sb_i, sb_z in enumerate((zd + 0.13, zd - 0.11), start=1):
            make_box(f"Slide_Bar_{sb_i}_{side}", (0.98, 0.06, 0.055), (1.72, cy, sb_z), col, mats["steel"], parent=root)
        make_box(f"Crosshead_Guide_Bracket_{side}", (0.12, 0.18, 0.42), (1.22, cy, zd + 0.02), col, mats["iron"], parent=root)

        # Crosshead sliding block & piston rod
        crosshead = make_box(f"Crosshead_{side}", (0.28, 0.11, 0.24), (1.78, cy, zd + 0.01), col, mats["steel"], parent=root, bevel=0.01, bevel_segs=1)
        make_cyl(f"Piston_Rod_{side}", 0.04, 0.62, (2.12, cy, zd + 0.01), col, mats["steel"], segs=12, rot=(0, math.pi * 0.5, 0), parent=root)

        # Horizontal Coupling / Side Rod tying all 3 driving crankpins
        rod_len = DRIVER_XS[0] - DRIVER_XS[-1] + 0.18
        rod_xc = (DRIVER_XS[0] + DRIVER_XS[-1]) * 0.5
        coupling = make_box(f"Coupling_Rod_{side}", (rod_len, 0.055, 0.095), (rod_xc, sy * (WHEEL_OUT_Y + 0.11), zd - crank_r), col, mats["steel"], parent=root, bevel=0.008, bevel_segs=1)

        # Main Connecting Rod (crosshead -> center driver #2 crankpin)
        mx0, mz0 = 1.78, zd + 0.01
        mx1, mz1 = DRIVER_XS[1], zd - crank_r
        m_len = math.hypot(mx1 - mx0, mz1 - mz0)
        m_ang = math.atan2(mz1 - mz0, mx1 - mx0)
        main_rod = make_box(f"Main_Rod_{side}", (m_len, 0.06, 0.10), ((mx0 + mx1) * 0.5, sy * (WHEEL_OUT_Y + 0.18), (mz0 + mz1) * 0.5), col, mats["steel"], rot=(0, -m_ang, 0), parent=root, bevel=0.008, bevel_segs=1)

        # Valve link rod
        make_box(f"Valve_Rod_{side}", (1.35, 0.03, 0.045), (1.58, cy + sy * 0.08, zd + 0.41), col, mats["steel"], parent=root)

        animated_rods.append({
            "coupling": coupling,
            "main": main_rod,
            "crosshead": crosshead,
            "base_x": rod_xc,
            "base_z": zd - crank_r,
            "cross_x0": mx0,
            "cross_z0": mz0,
            "pin_x0": mx1,
            "pin_z0": mz1,
        })

        # Brake shoes hugging the rear rim of each driver
        for idx, dx in enumerate(DRIVER_XS, start=1):
            make_box(f"Brake_Shoe_{idx}_{side}", (0.10, 0.09, 0.34), (dx - DRIVER_RADIUS - 0.04, sy * WHEEL_OUT_Y, zd - 0.06), col, mats["iron"], rot=(0, 0.15, 0), parent=root)

    return animated_rods


# =============================================================================
# 6. BOILER BARREL, SMOKEBOX, DIAMOND STACK, DOMES, BELL & PIPING
# =============================================================================

def build_boiler_and_fittings(col, mats, budget, root):
    bc_z = BOILER_CENTER_Z
    segs = budget["cyl_segs"]
    d_segs = budget["dome_segs"]

    # Main boiler barrel
    b_len = BOILER_X1 - BOILER_X0
    b_xc = (BOILER_X0 + BOILER_X1) * 0.5
    make_cyl("Boiler_Barrel", BOILER_RADIUS, b_len, (b_xc, 0, bc_z), col, mats["boiler"], segs=segs, rot=(0, math.pi * 0.5, 0), parent=root)

    # Raised circumferential boiler straps & optional rivets
    for idx, bx in enumerate((-1.25, -0.45, 0.35, 1.15, 1.92), start=1):
        make_cyl(f"Boiler_Band_{idx}", BOILER_RADIUS + 0.018, 0.075, (bx, 0, bc_z), col, mats["brass"], segs=segs, rot=(0, math.pi * 0.5, 0), parent=root)
        if INCLUDE_RIVETS:
            riv_n = max(8, segs // budget["rivet_stride"])
            riv_parts = []
            for r_i in range(riv_n):
                ang = (r_i / riv_n) * math.tau
                ry = math.cos(ang) * (BOILER_RADIUS + 0.024)
                rz = bc_z + math.sin(ang) * (BOILER_RADIUS + 0.024)
                riv_parts.append(make_cyl(f"R_{r_i}", 0.016, 0.022, (bx, ry, rz), col, mats["steel"], segs=6, rot=(0, math.pi * 0.5, 0), smooth=False))
            riv_obj = join_objects(riv_parts, f"Boiler_Rivets_{idx}")
            riv_obj.parent = root

    # Smokebox (slightly larger diameter drum)
    sb_len = SMOKEBOX_X1 - SMOKEBOX_X0
    sb_xc = (SMOKEBOX_X0 + SMOKEBOX_X1) * 0.5
    make_cyl("Smokebox", BOILER_RADIUS + 0.045, sb_len, (sb_xc, 0, bc_z), col, mats["iron"], segs=segs, rot=(0, math.pi * 0.5, 0), parent=root)
    make_cyl("Smokebox_Door", BOILER_RADIUS - 0.12, 0.12, (SMOKEBOX_X1 + 0.04, 0, bc_z), col, mats["iron"], segs=segs, rot=(0, math.pi * 0.5, 0), parent=root)
    # Smokebox convex rim + front "100" numberplate (00:00, 00:05)
    make_cyl("Numberplate_Disc", 0.30, 0.05, (SMOKEBOX_X1 + 0.12, 0, bc_z), col, mats["iron"], segs=24, rot=(0, math.pi * 0.5, 0), parent=root)
    make_text_obj("Numberplate_100", LOCO_NUMBER, 0.30, 0.02, (SMOKEBOX_X1 + 0.16, 0, bc_z), (math.pi * 0.5, 0, math.pi * 0.5), col, mats["label"], parent=root)

    # Front saddle box supporting smokebox on cylinder frame
    make_box("Smokebox_Saddle", (1.05, 1.32, 0.85), (2.72, 0, RAIL_TOP_Z + 1.15), col, mats["iron"], parent=root, bevel=0.02, bevel_segs=1)

    # Front Oil Headlamp & Curved Bracket (00:00, 00:25)
    make_box("Headlamp_Bracket", (0.58, 0.56, 0.08), (SMOKEBOX_X1 + 0.06, 0, bc_z + 0.68), col, mats["iron"], parent=root)
    make_box("Headlamp_Box", (0.48, 0.50, 0.58), (SMOKEBOX_X1 + 0.14, 0, bc_z + 1.02), col, mats["iron"], parent=root, bevel=0.015, bevel_segs=1)
    make_cyl("Headlamp_Lens", 0.20, 0.06, (SMOKEBOX_X1 + 0.39, 0, bc_z + 1.04), col, mats["glass"], segs=20, rot=(0, math.pi * 0.5, 0), parent=root)
    make_box("Headlamp_Chimney_Cap", (0.28, 0.28, 0.16), (SMOKEBOX_X1 + 0.14, 0, bc_z + 1.38), col, mats["iron"], parent=root)

    # Iconic Diamond Spark-Arrester Hollow Smokestack (00:13-00:14)
    stack_profile = [
        (0.36, 0.00),
        (0.28, 0.14),
        (0.24, 0.62),
        (0.56, 1.05),
        (0.62, 1.18),
        (0.50, 1.46),
        (0.54, 1.54),
        (0.46, 1.54),
        (0.36, 1.18),
        (0.21, 0.65),
    ]
    make_lathe("Diamond_Smokestack", stack_profile, (2.82, 0, bc_z + BOILER_RADIUS - 0.08), col, mats["iron"], segs=d_segs, parent=root, close_caps=False)

    # Brass Bell & Curved Yoke Frame (00:09)
    bell_x = 1.78
    bell_z = bc_z + BOILER_RADIUS + 0.18
    bell_profile = [(0.19, 0.0), (0.15, 0.08), (0.11, 0.24), (0.06, 0.34), (0.02, 0.38)]
    make_lathe("Brass_Bell", bell_profile, (bell_x, 0, bell_z + 0.08), col, mats["brass"], segs=20, parent=root, close_caps=True)
    for sy in (-1, 1):
        make_box(f"Bell_Yoke_{sy}", (0.05, 0.04, 0.44), (bell_x, sy * 0.22, bell_z + 0.14), col, mats["iron"], parent=root)

    # Front Sand Dome (flared base + cylindrical waist + domed cap)
    sand_profile = [
        (0.52, 0.00),
        (0.45, 0.12),
        (0.36, 0.28),
        (0.36, 0.72),
        (0.40, 0.78),
        (0.32, 0.96),
        (0.18, 1.08),
        (0.06, 1.14),
        (0.02, 1.24),
    ]
    make_lathe("Sand_Dome", sand_profile, (0.98, 0, bc_z + BOILER_RADIUS - 0.12), col, mats["boiler"], segs=d_segs, parent=root)

    # Ornate Tiered Rear Steam Dome (highlighted in 00:15-00:17, 00:21-00:24)
    steam_profile = [
        (0.56, 0.00),
        (0.48, 0.12),
        (0.40, 0.28),
        (0.42, 0.48),
        (0.47, 0.56),
        (0.39, 0.66),
        (0.39, 0.98),
        (0.44, 1.04),
        (0.35, 1.18),
        (0.20, 1.32),
        (0.06, 1.38),
        (0.04, 1.48),
    ]
    make_lathe("Steam_Dome", steam_profile, (-0.52, 0, bc_z + BOILER_RADIUS - 0.12), col, mats["boiler"], segs=d_segs, parent=root)
    # Dual brass safety valve / whistle stacks atop steam dome
    for w_i, wy in enumerate((-0.11, 0.11), start=1):
        make_cyl(f"Safety_Valve_{w_i}", 0.036, 0.28, (-0.52, wy, bc_z + BOILER_RADIUS + 1.30), col, mats["brass"], segs=12, parent=root)

    # Boiler Handrails & Curved Sand Pipes (00:26-00:27)
    p_segs = budget["pipe_segs"]
    for side, sy in (("L", 1), ("R", -1)):
        hy = sy * (BOILER_RADIUS + 0.11)
        hz = bc_z + 0.24
        make_tube_curve(f"Handrail_{side}", [(SMOKEBOX_X1 - 0.1, hy, hz), (BOILER_X0 + 0.05, hy, hz)], 0.024, col, mats["brass"], res=4, bevel_res=max(2, p_segs // 3), parent=root)
        # Handrail stanchions
        for s_i, sx in enumerate((2.9, 1.7, 0.5, -0.7, -1.5), start=1):
            make_cyl(f"Handrail_Post_{s_i}_{side}", 0.018, 0.12, (sx, sy * (BOILER_RADIUS + 0.05), hz), col, mats["steel"], segs=8, rot=(math.pi * 0.5, 0, 0), parent=root)
        # Curved sand pipe descending from sand dome toward front drivers
        sp_pts = [
            (0.98, sy * 0.34, bc_z + BOILER_RADIUS + 0.16),
            (1.12, sy * 0.56, bc_z + 0.32),
            (1.36, sy * 0.68, bc_z - 0.22),
            (1.70, sy * 0.60, RAIL_TOP_Z + 0.62),
        ]
        make_tube_curve(f"Sand_Pipe_{side}", sp_pts, 0.028, col, mats["steel"], res=6, bevel_res=max(2, p_segs // 3), parent=root)
        # Exterior feedwater/air pipe under running board
        make_tube_curve(f"Feed_Pipe_{side}", [(2.35, sy * (HALF_GAUGE + 0.26), RAIL_TOP_Z + 1.24), (-1.85, sy * (HALF_GAUGE + 0.26), RAIL_TOP_Z + 1.24)], 0.032, col, mats["iron"], res=4, bevel_res=3, parent=root)


# =============================================================================
# 7. CAB PANELS (WOOD/IRON CAB, WINDOWS, ARCHED OVERHANGING ROOF)
# =============================================================================

def build_cab_panels(col, mats, budget, root):
    cab_x0 = -3.72
    cab_x1 = -1.62
    cab_xc = (cab_x0 + cab_x1) * 0.5
    cab_len = cab_x1 - cab_x0
    cab_w = 2.38
    cab_hy = cab_w * 0.5
    fl_z = RAIL_TOP_Z + 1.38
    wall_h = 2.28

    # Cab floor & firebox backhead silhouette inside
    make_box("Cab_Floor", (cab_len + 0.12, cab_w, 0.12), (cab_xc, 0, fl_z), col, mats["wood"], parent=root)
    make_cyl("Firebox_Backhead", 0.62, 0.72, (cab_x1 - 0.28, 0, fl_z + 0.72), col, mats["iron"], segs=18, rot=(0, math.pi * 0.5, 0), parent=root)

    # Left & Right side walls with recessed twin window openings
    for side, sy in (("L", 1), ("R", -1)):
        wy = sy * (cab_hy - 0.05)
        # Lower solid wainscot panel
        make_box(f"Cab_Wall_Low_{side}", (cab_len, 0.09, 1.05), (cab_xc, wy, fl_z + 0.56), col, mats["cab"], parent=root, bevel=0.01, bevel_segs=1)
        # Upper header beam
        make_box(f"Cab_Wall_Top_{side}", (cab_len, 0.09, 0.30), (cab_xc, wy, fl_z + wall_h - 0.15), col, mats["cab"], parent=root)
        # Vertical mullions framing 2 side windows
        for m_i, mx in enumerate((cab_x0 + 0.10, cab_xc, cab_x1 - 0.10), start=1):
            make_box(f"Cab_Mullion_{m_i}_{side}", (0.18, 0.10, 0.96), (mx, wy, fl_z + 1.56), col, mats["cab"], parent=root)
        # Window frames & panes
        for w_i, wx in enumerate((cab_x0 + 0.58, cab_x1 - 0.58), start=1):
            make_box(f"Cab_Window_Pane_{w_i}_{side}", (0.76, 0.02, 0.90), (wx, wy, fl_z + 1.56), col, mats["glass"], parent=root)
            make_box(f"Cab_Window_Sill_{w_i}_{side}", (0.82, 0.13, 0.045), (wx, wy, fl_z + 1.09), col, mats["wood"], parent=root)
        # Exterior vertical cab grab iron
        make_tube_curve(f"Cab_Grab_{side}", [(cab_x0 + 0.05, sy * (cab_hy + 0.09), fl_z + 0.25), (cab_x0 + 0.05, sy * (cab_hy + 0.09), fl_z + 1.82)], 0.022, col, mats["steel"], res=3, bevel_res=3, parent=root)

    # Front bulkhead wrapping around boiler throat
    make_box("Cab_Front_Wall", (0.10, cab_w, wall_h), (cab_x1 - 0.05, 0, fl_z + wall_h * 0.5), col, mats["cab"], parent=root)

    # Arched overhanging cab roof (matches 00:04, 00:28)
    roof_len = cab_len + 0.72
    roof_xc = cab_xc - 0.18
    roof_segs = 10
    roof_parts = []
    for s in range(roof_segs):
        t = (s + 0.5) / roof_segs - 0.5
        ry = t * (cab_w + 0.42)
        arch = math.cos(t * math.pi) * 0.28
        tilt = -math.sin(t * math.pi) * 0.34
        roof_parts.append(make_box(f"Roof_Seg_{s}", (roof_len, (cab_w + 0.46) / roof_segs + 0.02, 0.06), (roof_xc, ry, fl_z + wall_h + arch), col, mats["cab"], rot=(tilt, 0, 0)))
    roof = join_objects(roof_parts, "Cab_Roof")
    roof.parent = root


# =============================================================================
# 8. TENDER ("SILVERTON R.R. CO." + COAL BUNKER + BOGIE SIDEFRAMES)
# =============================================================================

def build_tender(col, mats, budget, root):
    tx = TENDER_X_CENTER
    tl = TENDER_LENGTH
    tw = TENDER_WIDTH
    deck_z = RAIL_TOP_Z + 0.92
    tank_h = 1.32

    # Underframe sill + rear coupler + drawbar to locomotive
    make_box("Tender_Chassis", (tl + 0.24, tw + 0.08, 0.26), (tx, 0, deck_z), col, mats["iron"], parent=root, bevel=0.014, bevel_segs=1)
    make_box("Drawbar_Loco_Tender", (1.05, 0.18, 0.09), (-3.85, 0, deck_z), col, mats["steel"], parent=root)
    make_box("Tender_Coupler_Rear", (0.34, 0.30, 0.24), (tx - tl * 0.5 - 0.22, 0, deck_z - 0.04), col, mats["steel"], parent=root)

    # Flared-lip water/coal tank body panels
    make_box("Tender_Body", (tl, tw, tank_h), (tx, 0, deck_z + tank_h * 0.5 + 0.12), col, mats["cab"], parent=root, bevel=0.016, bevel_segs=budget["bevel_segs"])
    make_box("Tender_Flared_Lip", (tl + 0.16, tw + 0.18, 0.10), (tx, 0, deck_z + tank_h + 0.16), col, mats["iron"], parent=root, bevel=0.012, bevel_segs=1)

    # Recessed coal bunker heap inside front half of tender
    coal_parts = []
    for i in range(6):
        ang = (i / 6) * math.tau
        r = 0.28 + (i % 3) * 0.18
        coal_parts.append(make_cone(f"Coal_{i}", 0.55, 0.18, 0.42, (tx + 0.65 + math.cos(ang) * r, math.sin(ang) * r * 0.9, deck_z + tank_h + 0.24), col, mats["coal"], segs=7, smooth=False))
    coal_obj = join_objects(coal_parts, "Tender_Coal_Heap")
    coal_obj.parent = root

    # Raised 3D typography "SILVERTON R.R. CO." on BOTH tender sides (00:19-00:20, 00:29)
    make_text_obj("Tender_Sign_L", TENDER_LABEL, 0.28, 0.015, (tx, tw * 0.5 + 0.015, deck_z + 0.78), (math.pi * 0.5, 0, math.pi), col, mats["label"], parent=root)
    make_text_obj("Tender_Sign_R", TENDER_LABEL, 0.28, 0.015, (tx, -tw * 0.5 - 0.015, deck_z + 0.78), (math.pi * 0.5, 0, 0), col, mats["label"], parent=root)

    # Rear safety ladder
    lx = tx - tl * 0.5 - 0.09
    for sy in (-0.22, 0.22):
        make_cyl(f"Tender_Ladder_Rail_{sy}", 0.018, 1.45, (lx, sy, deck_z + 0.85), col, mats["steel"], segs=8, parent=root)
    for r_i in range(5):
        make_cyl(f"Tender_Ladder_Rung_{r_i}", 0.014, 0.44, (lx, 0, deck_z + 0.30 + r_i * 0.28), col, mats["steel"], segs=8, rot=(math.pi * 0.5, 0, 0), parent=root)

    # Twin 2-axle bogie sideframes & equalizer springs
    for b_idx, bx in enumerate(TENDER_BOGIE_XS, start=1):
        for side, sy in (("L", 1), ("R", -1)):
            by = sy * (WHEEL_OUT_Y + 0.10)
            make_box(f"Tender_Bogie{b_idx}_Frame_{side}", (TENDER_AXLE_SPREAD * 2.0 + 0.42, 0.09, 0.20), (bx, by, RAIL_TOP_Z + TENDER_WHEEL_RADIUS + 0.12), col, mats["iron"], parent=root, bevel=0.01, bevel_segs=1)
            build_leaf_spring(f"Tender_Bogie{b_idx}_Spring_{side}", bx, by + sy * 0.02, RAIL_TOP_Z + TENDER_WHEEL_RADIUS + 0.04, 0.52, max(2, budget["spring_leaves"] - 2), col, mats, root)


# =============================================================================
# OPTIONAL GLB IMPORT SLOT HOOKS (FALLBACKS INTACT)
# =============================================================================

def add_glb_import_slots(col, root):
    make_empty("GLB_Slot_Coal_Heap", (TENDER_X_CENTER + 0.65, 0.0, RAIL_TOP_Z + 2.40), col, root)
    make_empty("GLB_Slot_Crew_Engineer", (-2.65, -0.55, RAIL_TOP_Z + 1.44), col, root)
    make_empty("GLB_Slot_Trackside_Props", (2.8, 2.2, 0.0), col, root)


# =============================================================================
# OPTIONAL ANIMATION (120-FRAME WHEEL & COUPLING ROD LOOP)
# =============================================================================

def animate_running_gear(wheels, rods):
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 120
    crank_r = DRIVER_RADIUS * 0.45

    for f in range(1, 122, 10):
        scene.frame_set(f)
        ang = ((f - 1) / 120.0) * math.tau
        # Rotating (0, 0, -crank_r) by +ang around +Y yields (-sin*r, 0, -cos*r)
        dx_pin = -math.sin(ang) * crank_r
        dz_pin = (1.0 - math.cos(ang)) * crank_r
        for w in wheels:
            w.rotation_euler[1] = ang
            w.keyframe_insert(data_path="rotation_euler", index=1, frame=f)
        for r in rods:
            # Coupling rod orbits all 3 driver crankpins together
            r["coupling"].location.x = r["base_x"] + dx_pin
            r["coupling"].location.z = r["base_z"] + dz_pin
            r["coupling"].keyframe_insert(data_path="location", index=0, frame=f)
            r["coupling"].keyframe_insert(data_path="location", index=2, frame=f)

            # Exact slider-crank crosshead X position along horizontal slide bars
            dz_curr = (r["pin_z0"] + dz_pin) - r["cross_z0"]
            rest_len = math.hypot(r["pin_x0"] - r["cross_x0"], r["pin_z0"] - r["cross_z0"])
            horiz = math.sqrt(max(0.01, rest_len * rest_len - dz_curr * dz_curr))
            pin_x = r["pin_x0"] + dx_pin
            pin_z = r["pin_z0"] + dz_pin
            cross_x = pin_x + horiz
            r["crosshead"].location.x = cross_x
            r["crosshead"].keyframe_insert(data_path="location", index=0, frame=f)

            # Main connecting rod spans from crosshead to center driver crankpin
            r["main"].location.x = (cross_x + pin_x) * 0.5
            r["main"].location.z = (r["cross_z0"] + pin_z) * 0.5
            r["main"].rotation_euler[1] = -math.atan2(pin_z - r["cross_z0"], pin_x - cross_x)
            r["main"].keyframe_insert(data_path="location", index=0, frame=f)
            r["main"].keyframe_insert(data_path="location", index=2, frame=f)
            r["main"].keyframe_insert(data_path="rotation_euler", index=1, frame=f)


# =============================================================================
# STUDIO CAMERA, LIGHTING & VALIDATION REPORT
# =============================================================================

def setup_studio_camera_and_lighting(col):
    # Soft studio key sun + cool sky fill matching reference video
    bpy.ops.object.light_add(type="SUN", location=(8.0, -7.0, 11.0), rotation=(math.radians(48), math.radians(16), math.radians(38)))
    sun = bpy.context.active_object
    sun.name = "Key_Sun"
    sun.data.energy = 3.2
    sun.data.angle = math.radians(8.0)
    link_to_collection(sun, col)

    bpy.ops.object.light_add(type="AREA", location=(-9.0, 7.0, 6.0), rotation=(math.radians(62), 0.0, math.radians(-130)))
    fill = bpy.context.active_object
    fill.name = "Cool_Fill_Area"
    fill.data.energy = 260.0
    fill.data.size = 6.0
    fill.data.color = (0.82, 0.89, 1.0)
    link_to_collection(fill, col)

    # 3/4 Hero camera matching 00:02 / 00:25 video framing
    bpy.ops.object.camera_add(location=(9.2, -9.8, 3.85))
    cam = bpy.context.active_object
    cam.name = "Hero_Camera"
    cam.data.lens = 42.0
    direction = Vector((-1.4, 0.0, 1.85)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    link_to_collection(cam, col)


def print_assembly_report():
    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    total_verts = sum(len(o.data.vertices) for o in mesh_objs)
    total_polys = sum(len(o.data.polygons) for o in mesh_objs)
    curve_objs = [o for o in bpy.data.objects if o.type in ("CURVE", "FONT")]
    print("=" * 68)
    print(f"SILVERTON #100 ASSEMBLY BUILT | Detail={DETAIL_PRESET} | Materials={MATERIAL_MODE}")
    print(f"  Mesh objects : {len(mesh_objs)}")
    print(f"  Curve/Text   : {len(curve_objs)}")
    print(f"  Vertices     : {total_verts:,}")
    print(f"  Faces        : {total_polys:,}")
    print("=" * 68)


# =============================================================================
# MAIN ENTRY POINT
# =============================================================================

def build_steam_train(opts=None):
    global DETAIL_PRESET, MATERIAL_MODE
    opts = opts or parse_cli_args()
    DETAIL_PRESET = opts["detail"]
    MATERIAL_MODE = opts["materials"]
    budget = DETAIL_BUDGETS[DETAIL_PRESET]

    if CLEAR_SCENE:
        clear_scene()

    mats = build_material_palette(MATERIAL_MODE)
    col_root = get_or_create_collection("SteamTrain_Silverton100")
    col_track = get_or_create_collection("01_Track_Base", col_root)
    col_chassis = get_or_create_collection("02_Chassis_Frame", col_root)
    col_wheels = get_or_create_collection("03_Wheels_Axles", col_root)
    col_susp = get_or_create_collection("04_Suspension", col_root)
    col_rods = get_or_create_collection("05_Cylinders_Rods", col_root)
    col_boiler = get_or_create_collection("06_Boiler_Fittings", col_root)
    col_cab = get_or_create_collection("07_Cab_Panels", col_root)
    col_tender = get_or_create_collection("08_Tender", col_root)
    col_slots = get_or_create_collection("09_GLB_Import_Slots", col_root)
    col_studio = get_or_create_collection("10_Studio_Camera_Lights")

    root = make_empty("SteamTrain_Root", (0.0, 0.0, 0.0), col_root, display_size=0.75)

    if INCLUDE_TRACK:
        build_track_base(col_track, mats, budget)
    build_chassis_frame(col_chassis, mats, budget, root)
    wheels = build_wheels_and_axles(col_wheels, mats, budget, root)
    build_suspension(col_susp, mats, budget, root)
    rods = build_cylinders_and_rods(col_rods, mats, budget, root)
    build_boiler_and_fittings(col_boiler, mats, budget, root)
    build_cab_panels(col_cab, mats, budget, root)
    build_tender(col_tender, mats, budget, root)
    add_glb_import_slots(col_slots, root)
    setup_studio_camera_and_lighting(col_studio)

    if ANIMATE_WHEELS:
        animate_running_gear(wheels, rods)

    print_assembly_report()

    if opts.get("save"):
        os.makedirs(os.path.dirname(os.path.abspath(opts["save"])), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opts["save"]))
        print(f"Saved .blend -> {opts['save']}")
    if opts.get("export"):
        os.makedirs(os.path.dirname(os.path.abspath(opts["export"])), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=os.path.abspath(opts["export"]), export_format="GLB")
        print(f"Exported .glb -> {opts['export']}")


if __name__ == "__main__":
    build_steam_train()
