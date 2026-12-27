"""The Physical Master for the poster, rendered in Blender (Cycles) from the enclosure CAD.

blender -b --factory-startup -P render_device.py -- <front.stl> <back.stl> <display.png> <out.png> <width px> <height px> <samples> [cutout]
Straight from the front, on a light matte wall. With "cutout": no wall, transparent, a square of 66 mm. Millimetres.
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
front, back, display, out = args[:4]
width, height, samples = map(int, args[4:7])
cutout = args[7:] == ["cutout"]
DEPTH = 24.0
CX, CY, GLASS_Z = 9.0, 9.0, 21.5   # physical-master.json, z from the wall
WINDOW, ACTIVE = 33.4, 32.4

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, **values):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    for key, value in values.items():
        b.inputs[key.replace("_", " ")].default_value = value
    return m

plastic = material("plastic", Base_Color=(0.9, 0.9, 0.885, 1), Roughness=0.55)
# Rounds the shading of hard CAD edges a little, as a print has them.
bevel = plastic.node_tree.nodes.new("ShaderNodeBevel")
bevel.inputs["Radius"].default_value = 0.25
bevel.samples = 8
plastic.node_tree.links.new(bevel.outputs["Normal"], plastic.node_tree.nodes["Principled BSDF"].inputs["Normal"])

def device():
    pivot = bpy.data.objects.new("pivot", None)
    scene.collection.objects.link(pivot)
    # CAD: x right, y up, z to the viewer -> Blender: x right, z up, -y to the viewer.
    STAND_UP = Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Translation((0, 0, -DEPTH / 2))

    for path in (front, back):
        bpy.ops.wm.stl_import(filepath=path)
        o = bpy.context.object
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.002)
        bpy.ops.mesh.dissolve_limited(angle_limit=math.radians(0.5))
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
        o.data.materials.clear()
        o.data.materials.append(plastic)
        o.data.transform(STAND_UP)
        o.parent = pivot

    def disc(diameter, z, mat):
        bpy.ops.mesh.primitive_circle_add(vertices=256, radius=diameter / 2, fill_type="NGON", calc_uvs=True)
        o = bpy.context.object
        o.data.transform(STAND_UP @ Matrix.Translation((CX, CY, z)))
        o.data.materials.append(mat)
        o.parent = pivot

    disc(WINDOW + 1.2, GLASS_Z - 0.5, material("black", Base_Color=(0.002, 0.002, 0.002, 1), Roughness=0.4))
    screen = bpy.data.materials.new("screen")
    screen.use_nodes = True
    t = screen.node_tree
    t.nodes.clear()
    image = t.nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.load(display)
    emission = t.nodes.new("ShaderNodeEmission")
    output = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(image.outputs["Color"], emission.inputs["Color"])
    t.links.new(emission.outputs["Emission"], output.inputs["Surface"])
    disc(ACTIVE, GLASS_Z - 0.4, screen)

# A light, matte wall right behind the device: it hangs there, so its shadow does too.
wall = material("wall", Base_Color=(0.62, 0.66, 0.72, 1), Roughness=0.7)
if not cutout:
    bpy.ops.mesh.primitive_plane_add(size=900, location=(0, DEPTH / 2 + 0.2, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(wall)
device()


def area(position, size, power, tint=(1, 1, 1)):
    light = bpy.data.lights.new("softbox", "AREA")
    light.shape, light.size, light.size_y = "RECTANGLE", *size
    light.energy, light.color = power, tint
    o = bpy.data.objects.new("softbox", light)
    o.location = position
    o.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    scene.collection.objects.link(o)

area((-120, -110, 170), (150, 110), 540000)                    # key: above, front left
area((190, -90, 30), (50, 170), 210000)                         # strip on the right
area((0, 160, 120), (240, 60), 420000)                         # rim from behind
area((-40, -330, 90), (160, 160), 200000)                      # front fill
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.05, 0.052, 1)

cam = bpy.data.cameras.new("camera")
cam.sensor_fit = "HORIZONTAL"
cam.sensor_width, cam.lens = 36, 127.6 if cutout else 71
cam.clip_end = 2000
camera = bpy.data.objects.new("camera", cam)
camera.location = (0, -246, 0)
camera.rotation_euler = (-Vector(camera.location)).to_track_quat("-Z", "Y").to_euler()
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
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = width, height
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA" if cutout else "RGB"
scene.render.film_transparent = cutout
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
