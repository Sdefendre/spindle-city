"""Bake four shop interiors with headless Blender 4.5 (bpy, Python 3.11).
Run from the repo root. Only the resulting JPEG ships to players.
"""
from pathlib import Path
import tempfile
import math
import random
import bpy
import numpy as np

size = 384
rng = random.Random(731)
atlas = np.zeros((size * 2, size * 2, 4), dtype=np.float32)


def finish(name, color, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*color, 1)
    if glow:
        bs.inputs["Emission Color"].default_value = (*color, 1)
        bs.inputs["Emission Strength"].default_value = glow
    return mat


def box(mat, x, y, z, w, d, h):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    obj = bpy.context.object
    obj.dimensions = (w, d, h)
    obj.data.materials.append(mat)
    return obj


def area(x, y, z, power, width, tilt=0):
    bpy.ops.object.light_add(type="AREA", location=(x, y, z))
    lamp = bpy.context.object
    lamp.rotation_euler.x = tilt
    lamp.data.energy = power
    lamp.data.size = width
    lamp.data.color = (1, .79, .58)


for i, hue in enumerate([(.09,.23,.19), (.38,.15,.08), (.08,.15,.28), (.40,.32,.19)]):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = "AgX"
    wall = finish("Plaster", hue)
    wood = finish("Walnut", (.25,.105,.045))
    steel = finish("Iron", (.022,.026,.03))
    white = finish("Ivory", (.81,.74,.62))
    lamp = finish("Opal glass", (1,.7,.39), 6)
    books = [finish("Cloth", c) for c in [hue,(.52,.22,.08),(.62,.57,.41),(.16,.18,.14),(.38,.07,.045)]]
    box(wall,0,3.6,1.6,7,.12,3.6)
    for x in (-3.2,3.2):
        box(wall,x,1.6,1.6,.1,4,3.6)
    box(white,0,1.6,3.22,7,4,.1)
    for j in range(21):
        box(wood,(j-10)*.31,1.6,0,.304,4,.06)
    if i in (1, 3):
        # Counter-service cafes with a framed menu and ceramic mugs.
        box(steel,0,3.3,2.06,2.56,.16,1.52)
        for j in range(6):
            for x in (-.58,.58):
                box(white,x,3.20,2.48-.16*j,rng.uniform(.42,.88),.025,.021)
    for sign in [-1,1]:
        x = sign * (1.92 if i%2==0 else 2.38)
        box(steel,x,3.37,1.5,1.84,.13,2.7)
        for row in range(5):
            z = .24 + row*.51
            box(wood,x,3.17,z,1.84,.46,.055)
            if i%2:
                for j in range(5):
                    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=.095, depth=.18,
                                                       location=(x+(j-2)*.28,3.09,z+.12))
                    bpy.context.object.data.materials.append(white)
                continue
            for j in range(12):
                h = rng.uniform(.18,.42)
                box(rng.choice(books),x+(j-5.5)*.14,3.14,z+.03+h/2,.123,.23,h)
    if i%2==0:
        box(steel,0,3.43,1.97,1.57,.12,1.28)
        box(white,0,3.35,1.97,1.48,.05,1.19)
        for j in range(7):
            h = rng.uniform(.2,.96)
            box(rng.choice(books),(j-3)*.17,3.30,1.51+h/2,.15,.04,h)
    for x in (-1.14+i*.08,.89-i*.07):
        box(steel,x,1.35,2.93,.021,.021,.64)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.17, location=(x,1.35,2.55))
        bpy.context.object.data.materials.append(lamp)
        area(x,1.35,2.36,48,.45)
    side = 1 if i%2 else -1
    box(wood,side*.91,1.35,.53,2.22,.79,1.04)
    box(white,side*.91,1.35,1.08,2.31,.85,.07)
    for j in range(12):
        box(steel,side*.91+(j-5.5)*.18,.945,.54,.025,.03,.98)
    if i%2:
        box(steel,side,.99,1.35,.7,.33,.45)
        box(wood,-side,.94,.65,1.28,.85,.09)
        box(steel,-side,.94,.31,.12,.12,.62)
    for j in range(1 if i%2 else 3):
        x = -side*(.56+j*.54)
        box(wood,x,.61,.53,.46,.44,.065)
        for a in (-.17,.17):
            box(steel,x+a,.61,.27,.04,.04,.54)
        box(wall,x,.43,.84,.45,.07,.5)
    area(0,.05,2.95,195,3,1.07)
    bpy.ops.object.camera_add(location=(0,-3,1.55),rotation=(math.pi/2,0,0))
    scene.camera = bpy.context.object
    scene.camera.data.lens = 34
    # Render to a temporary file so Blender can read the color-managed pixels.
    with tempfile.TemporaryDirectory() as folder:
        scene.render.filepath = str(Path(folder)/"shop.png")
        bpy.ops.render.render(write_still=True)
        tile = bpy.data.images.load(scene.render.filepath)
        x, y = (i%2)*size, (i//2)*size
        atlas[y:y+size,x:x+size] = np.array(tile.pixels[:]).reshape(size,size,4)

image = bpy.data.images.new("Stores", width=2*size, height=2*size)
image.pixels.foreach_set(atlas.ravel())
image.filepath_raw = str(Path('dist/assets/materials/storefronts.jpg').resolve())
image.file_format = 'JPEG'
image.save()
