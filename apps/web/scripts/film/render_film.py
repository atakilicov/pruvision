"""The product page's film: the Physical Master turns, comes apart and closes again (Blender, Cycles).

blender -b --factory-startup -P render_film.py -- <front.stl> <back.stl> <display.png> <out dir> <px> <samples> <frames> [<frame> ...]
<frames> pictures with a transparent background, 000.png ... ; name single frames to test them.
With DESK=<stand.stl> it renders one picture instead: desk.png, the device on its desk stand.
Enclosure and positions come from hardware/enclosure/pruvision_enclosure.scad. Millimetres.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
front, back, display, out = args[:4]
px, samples, count = map(int, args[4:7])
only = [int(a) for a in args[7:]] or range(count)

# pruvision_enclosure.scad
DEPTH, DISPLAY = 24.0, (9.0, 9.0)
PCB_TOP, PCB_T = 13.0, 1.6
DISPLAY_BACK, DISPLAY_T = 17.3, 4.2
ESP_X, ESP_Y0, ESP_W, ESP_H = -11.0, -28.8, 18.0, 23.5
BOSSES = [(-24, 24), (24, 24), (24, -24), (-24, -24)]
HEIGHT, STAND_TILT, STAND_LIFT, STAND_BASE = 60.0, 15.0, 28.0, 7.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# CAD: x right, y up, z to the viewer -> Blender: x right, z up, -y to the viewer.
STAND_UP = Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Translation((0, 0, -DEPTH / 2))


def material(name, color, roughness=0.5, metallic=0.0, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metallic
    for key, value in more.items():
        b.inputs[key.replace("_", " ")].default_value = value
    return m


def soften(m, radius):
    """Rounds the shading of hard edges a little."""
    n = m.node_tree.nodes.new("ShaderNodeBevel")
    n.inputs["Radius"].default_value = radius
    n.samples = 6
    m.node_tree.links.new(n.outputs["Normal"], m.node_tree.nodes["Principled BSDF"].inputs["Normal"])
    return m


shell = soften(material("shell", (0.86, 0.87, 0.88), 0.5), 0.25)
mask = soften(material("solder mask", (0.010, 0.018, 0.030), 0.36), 0.1)
black = soften(material("black", (0.006, 0.006, 0.008), 0.42), 0.1)
glass = material("glass", (0.002, 0.002, 0.003), 0.06, Coat_Weight=1.0)
gold = material("gold", (0.95, 0.62, 0.26), 0.28, 1.0)
steel = soften(material("steel", (0.72, 0.74, 0.78), 0.26, 1.0), 0.12)
ceramic = material("ceramic", (0.75, 0.78, 0.8), 0.4)

pivot = bpy.data.objects.new("pivot", None)
scene.collection.objects.link(pivot)
layers = {}
for name in ("front", "display", "board", "back", "screws"):
    e = bpy.data.objects.new(name, None)
    e.parent = pivot
    scene.collection.objects.link(e)
    layers[name] = e


def put(o, layer, mat, matrix=Matrix()):
    o.data.transform(STAND_UP @ matrix)
    o.data.materials.clear()
    o.data.materials.append(mat)
    o.parent = layers[layer]
    return o


def stl(path, layer):
    bpy.ops.wm.stl_import(filepath=path)
    o = bpy.context.object
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.002)
    bpy.ops.mesh.dissolve_limited(angle_limit=math.radians(0.5))
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    put(o, layer, shell)


def box(layer, mat, x, y, z, w, h, d):
    """Lower corner of z, centre of x and y."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    return put(bpy.context.object, layer, mat, Matrix.Translation((x, y, z + d / 2)) @ Matrix.Diagonal((w, h, d, 1)))


def disc(layer, mat, x, y, z, diameter, d, vertices=128):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=diameter / 2, depth=d)
    o = bpy.context.object
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    return put(o, layer, mat, Matrix.Translation((x, y, z + d / 2)))


def plate(layer, mat, w, h, r, z, d):
    """Rounded rectangle."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        pts += [(cx + r * math.cos(math.radians(a0 + k * 7.5)), cy + r * math.sin(math.radians(a0 + k * 7.5))) for k in range(13)]
    n = len(pts)
    mesh = bpy.data.meshes.new("plate")
    mesh.from_pydata(
        [(x, y, z) for x, y in pts] + [(x, y, z + d) for x, y in pts], [],
        [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)])
    o = bpy.data.objects.new("plate", mesh)
    scene.collection.objects.link(o)
    return put(o, layer, mat)


def merge(layer, mat, items):
    """Many small flat cylinders as one mesh."""
    vertices, faces = [], []
    for x, y, z, r, d in items:
        base, n = len(vertices), 20
        for zz in (z, z + d):
            vertices += [(x + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), zz) for k in range(n)]
        faces += [[base + k for k in range(n)][::-1], [base + n + k for k in range(n)]]
        faces += [[base + k, base + (k + 1) % n, base + n + (k + 1) % n, base + n + k] for k in range(n)]
    mesh = bpy.data.meshes.new("dots")
    mesh.from_pydata(vertices, [], faces)
    o = bpy.data.objects.new("dots", mesh)
    scene.collection.objects.link(o)
    return put(o, layer, mat)


stl(front, "front")
stl(back, "back")

# Display module
dx, dy = DISPLAY
disc("display", mask, dx, dy, DISPLAY_BACK, 37, 1.6)
box("display", mask, dx, dy - 19.5, DISPLAY_BACK, 28, 7, 1.6)
disc("display", glass, dx, dy, DISPLAY_BACK + 1.6, 35, DISPLAY_T - 1.6)
merge("display", gold, [(dx + (k - 3.5) * 2.54, dy - 21, DISPLAY_BACK + 1.6, 0.8, 0.05) for k in range(8)])
box("display", black, dx, dy - 21, DISPLAY_BACK - 2.5, 20.3, 2.5, 2.5)
for k in range(8):
    box("display", gold, dx + (k - 3.5) * 2.54, dy - 21, PCB_TOP - PCB_T, 0.6, 0.6, DISPLAY_BACK - PCB_TOP + PCB_T)

lit = bpy.data.materials.new("screen")
lit.use_nodes = True
t = lit.node_tree
t.nodes.clear()
image, emission, output = (t.nodes.new(n) for n in ("ShaderNodeTexImage", "ShaderNodeEmission", "ShaderNodeOutputMaterial"))
image.image = bpy.data.images.load(display)
emission.inputs["Strength"].default_value = 1.15
t.links.new(image.outputs["Color"], emission.inputs["Color"])
t.links.new(emission.outputs["Emission"], output.inputs["Surface"])
bpy.ops.mesh.primitive_circle_add(vertices=256, radius=16.2, fill_type="NGON", calc_uvs=True)
put(bpy.context.object, "display", lit, Matrix.Translation((dx, dy, DISPLAY_BACK + DISPLAY_T + 0.04)))

# Perfboard with its pads, and the ESP32-S3-Zero on it
plate("board", mask, 54, 54, 5, PCB_TOP - PCB_T, PCB_T)
grid = [(-24.13 + i * 2.54, -24.13 + j * 2.54) for i in range(20) for j in range(20)]
grid = [(x, y) for x, y in grid if all(math.hypot(x - bx, y - by) > 3.2 for bx, by in BOSSES)]
merge("board", gold, [(x, y, PCB_TOP, 0.85, 0.05) for x, y in grid])
merge("board", black, [(x, y, PCB_TOP, 0.45, 0.07) for x, y in grid])
merge("board", steel, [(x, y, PCB_TOP, 2.2, 0.05) for x, y in BOSSES])
esp_y = ESP_Y0 + ESP_H / 2
box("board", black, ESP_X, esp_y, PCB_TOP + 0.1, ESP_W, ESP_H, 1)
top = PCB_TOP + 1.1
merge("board", gold, [(ESP_X + s * 8.1, ESP_Y0 + 2.2 + k * 2.54, top, 0.7, 0.05) for s in (-1, 1) for k in range(9)])
box("board", soften(material("chip", (0.02, 0.02, 0.024), 0.55), 0.1), ESP_X, esp_y + 1.5, top, 7, 7, 0.85)
box("board", ceramic, ESP_X + 1, ESP_Y0 + ESP_H - 1.6, top, 5.2, 1.6, 1.0)
for s in (-1, 1):
    box("board", steel, ESP_X + s * 4.4, esp_y - 5.4, top, 2.6, 1.9, 0.9)
    disc("board", black, ESP_X + s * 4.4, esp_y - 5.4, top + 0.9, 1.1, 0.25, 32)
for i, (x, y) in enumerate([(-4.8, 5), (-4.8, 3.4), (4.9, 5), (4.9, 3), (4.9, 1.2), (-4.9, 0.5), (-2, -4), (0.4, -4)]):
    box("board", ceramic if i % 2 else black, ESP_X + x, esp_y + y, top, 1.0, 0.55, 0.45)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.63, depth=7.2)      # USB-C, stretched to a stadium
usb = bpy.context.object
for v in usb.data.vertices:
    v.co.x += math.copysign(2.84, v.co.x) if abs(v.co.x) > 1e-4 else 0
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
put(usb, "board", steel, Matrix.Translation((ESP_X, ESP_Y0 + 3.6, top + 1.63)) @ Matrix.Rotation(math.radians(90), 4, "X"))

for x, y in BOSSES:
    disc("screws", steel, x, y, 0.6, 3.8, 1.8, 48)
    disc("screws", steel, x, y, 2.4, 2.0, 11.5, 32)

# Night: a cool moon from the upper right, the last pink of the horizon from the lower left
def area(position, size, power, tint):
    light = bpy.data.lights.new("softbox", "AREA")
    light.shape, light.size, light.size_y = "RECTANGLE", *size
    light.energy, light.color = power, tint
    o = bpy.data.objects.new("softbox", light)
    o.location = position
    o.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    scene.collection.objects.link(o)


area((130, -150, 175), (90, 90), 760000, (0.84, 0.92, 1.0))
area((60, 190, 150), (260, 60), 800000, (0.42, 0.68, 1.0))
area((-200, 30, -60), (60, 200), 420000, (1.0, 0.47, 0.42))
area((-60, -340, 60), (160, 160), 130000, (0.86, 0.92, 1.0))
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.020, 0.032, 0.050, 1)

cam = bpy.data.cameras.new("camera")
cam.sensor_width, cam.lens, cam.clip_end = 36, 127.6, 3000
camera = bpy.data.objects.new("camera", cam)
camera.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(camera)
scene.camera = camera

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
scene.cycles.device = "GPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.use_persistent_data = False   # with it, long runs lost a material on the GPU
scene.view_settings.view_transform = "Standard"
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = px, px * 3 // 4
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"


def ease(t, a, b):
    x = min(1, max(0, (t - a) / (b - a)))
    return x * x * x * (x * (6 * x - 15) + 10)


if stand := os.environ.get("DESK"):
    # The stand's own coordinates are the desk's: x right, z up, front towards -y (scad: on_stand).
    bpy.ops.wm.stl_import(filepath=stand)
    foot = bpy.context.object
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    foot.data.materials.append(shell)
    desk = bpy.data.objects.new("desk", None)
    scene.collection.objects.link(desk)
    foot.parent = pivot.parent = desk
    low = (STAND_LIFT - STAND_BASE) / math.cos(math.radians(STAND_TILT))
    pivot.matrix_local = (Matrix.Translation((0, 0, STAND_BASE)) @ Matrix.Rotation(math.radians(90 - STAND_TILT), 4, "X")
                          @ Matrix.Translation((0, low + HEIGHT / 2, 0)) @ STAND_UP.inverted())
    desk.matrix_world = Matrix.Rotation(math.radians(9), 4, "X") @ Matrix.Rotation(math.radians(30), 4, "Z") @ Matrix.Translation((0, 0, -46))
    camera.location = (0, -560, 0)
    scene.render.filepath = f"{out}/desk.png"
    bpy.ops.render.render(write_still=True)
    sys.exit()

APART = {"front": 66, "display": 25, "board": -7, "back": -36, "screws": -58}   # mm towards the viewer
for f in only:
    t = f / (count - 1)
    yaw = 52 * ease(t, 0.02, 0.44) + 8 * ease(t, 0.40, 0.70) - 60 * ease(t, 0.68, 0.98)
    pitch = 18 * ease(t, 0.06, 0.42) - 18 * ease(t, 0.68, 0.98)
    away = ease(t, 0.18, 0.46) - ease(t, 0.70, 0.96)
    camera.location = (8 * away, -430 - 190 * away, 0)      # 121 mm across at the device, 175 when it is open
    pivot.rotation_euler = (Matrix.Rotation(math.radians(pitch), 4, "X") @ Matrix.Rotation(math.radians(yaw), 4, "Z")).to_euler()
    for i, name in enumerate(APART):
        late = 0.012 * i
        o = ease(t, 0.24 + late, 0.46 + late) - ease(t, 0.66 + (0.048 - late), 0.86 + (0.048 - late))
        layers[name].location = (0, -APART[name] * o, 0)
    scene.render.filepath = f"{out}/{f:03d}.png"
    bpy.ops.render.render(write_still=True)
