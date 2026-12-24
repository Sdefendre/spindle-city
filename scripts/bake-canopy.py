"""Render a branch-and-leaf cutout with Blender 4.5 Cycles, from repo root."""
from math import sin, cos, tau, pi
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

rng = Random(417)
rand = rng.uniform
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 5
scene.cycles.max_bounces = 1
scene.render.resolution_x = scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(Path('dist/assets/materials/maple.png').resolve())
scene.world = bpy.data.worlds.new('Sky')
scene.world.color = (.55,.63,.74)
points, faces, colors = [], [], []


def ring(center, axis, radius, n):
    x = axis.orthogonal().normalized() * radius
    y = axis.normalized().cross(x)
    return [center+x*cos(tau*i/n)+y*sin(tau*i/n) for i in range(n)]


def limb(a, b, radius):
    k = len(points)
    points.extend(ring(a,b-a,radius,6))
    points.extend(ring(b,b-a,radius*.5,6))
    for i in range(6):
        j = (i+1)%6
        faces.append((k+i,k+j,k+j+6,k+i+6))
        colors.append(0)


base = Vector((0,0,.16))
for i in range(23):
    angle = i*2.4
    radius = rand(.95,1.6)*(1-.64*(i/23)**3)
    tip = Vector((radius*cos(angle),radius*sin(angle),1.6+i*.102+rand(-.3,.3)))
    elbow = base.lerp(tip,.41)+Vector((0,0,.38))
    limb(base,elbow,.064)
    limb(elbow,tip,.042)
    for j in range(17):
        offset = Vector((rand(-.53,.53),rand(-.55,.55),rand(-.4,.45)))
        twig = tip+offset
        limb(tip,twig,.014)
        for _ in range(56):
            pos = twig+Vector((rand(-.32,.32),rand(-.31,.31),rand(-.23,.29)))
            axis = Vector((rand(-1,1),rand(-1,1),rand(.18,1)))
            k = len(points)
            points.extend(ring(pos,axis,rand(.055,.122),5))
            faces.append(tuple(range(k,k+5)))
            colors.append(rng.randint(1,5))

mesh = bpy.data.meshes.new('Maple')
mesh.from_pydata(points,[],faces)
for color in [(.15,.10,.063),(.21,.38,.07),(.12,.24,.06),(.33,.47,.09),(.14,.32,.06),(.31,.42,.13)]:
    mat = bpy.data.materials.new('Bark or leaf')
    mat.diffuse_color = (*color,1)
    mesh.materials.append(mat)
mesh.polygons.foreach_set('material_index',colors)
scene.collection.objects.link(bpy.data.objects.new('Maple',mesh))
bpy.ops.object.light_add(type='SUN',rotation=(.58,-.46,.2))
bpy.context.object.data.energy = 3.6
bpy.ops.object.camera_add(location=(0,-10,2.4),rotation=(pi/2,0,0))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 5.25
bpy.ops.render.render(write_still=True)
