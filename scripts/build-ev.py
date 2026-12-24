"""Prepare the four credited Sketchfab downloads with Blender 4.5 LTS.
Usage: python scripts/build-ev.py <source-directory> <y|three|x|truck>
The input files are the original Objaverse GLBs named by Sketchfab UID.
This script only transforms, simplifies and groups existing triangles.
"""
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

model = sys.argv[2]
ids = {'y':'c0a86cac582d4b33aba0fb1b1912d970','three':'5ef9b845aaf44203b6d04e2c677e444f',
       'x':'6a5469a1b776431cb1e1e17a72a2c4f5','truck':'fb9ac6229f6d4b2aae553b141668ba2f'}
source = Path(sys.argv[1])/(ids[model]+'.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source.resolve()))
# Orient to Blender -Y forward before glTF export. Source coordinates differ
# between artists, including the handedness of the visible side of the rims.
def orient(p):
    x,y,z=p
    return {'y':(x+.003,y-.129,z+.0815),'three':(-x,-y+5,z+74.5),
            'x':(y+.448,1.56-x,z+.012),'truck':(-y-.06,x+.042,z+1.012)}[model]


def classify(name,m):
    if model=='y':
        n=int(name.split('_')[0])
        if n<=33:
            if m=='tires': return 'tire'
            if m=='wheels': return 'rim'
            return None
        if m=='interior': return None
        if n==80: return 'trim'
        if m=='body': return 'paint'
        if m=='glass_body': return 'glass'
        if n in (40,63,67,94,95): return 'tail'
        if n in (59,68): return 'head'
        if m=='chrome': return 'chrome'
    if model=='three':
        if name.startswith('wheels'):
            if m in ('wheels.2','wheels.3'): return 'tire'
            if m in ('wheels.1','wheels.4','wheels.6'): return 'rim'
            return None
        if m.startswith('primary'): return 'paint'
        if m.startswith('glass'): return 'glass'
        if name.startswith('tembus_depan'): return 'head'
        if m in ('left_rear_light','right_rear_light','breaklight_l','tembus_red.0'): return 'tail'
        if 'front_light' in m or m in ('foglight_r','foglight_l'): return 'head'
        if m in ('aluminium2.0','aluminium_light.0','back_chrome_light.0'): return 'chrome'
        if any(w in name.lower() for w in ['seat','interior','movsteer','steering','dashboard','carpet','hub_']): return None
    if model=='x':
        n=int(name.split('_')[1])
        if n<36:
            if m=='Tyre': return 'tire'
            return 'rim' if m=='Aluminum' else 'hub'
        if m=='Car_Paint': return 'paint'
        if m=='Window_Glass': return 'glass'
        if m=='Red_Light_Glass': return 'tail'
        if m in ('Light_Glass','Light_Glass_Simple'): return 'head'
        if m in ('Aluminum','Mirror'): return 'chrome'
    if model=='truck':
        n=int(name.split('_')[1])
        if n<25 or n>29: return 'tire' if m=='Material' else 'rim'
        return {25:'paint',26:'glass',27:'head',28:'trim',29:'tail'}[n]
    return 'trim'


groups={}
for obj in list(bpy.context.scene.objects):
    if obj.type!='MESH': continue
    group=classify(obj.name,obj.data.materials[0].name)
    if not group: continue
    mesh=obj.data
    mat=obj.matrix_world
    coords=[orient(mat@v.co) for v in mesh.vertices]
    # Keep one complete front wheel, then instance this source wheel in game.
    wheel=group in ('tire','rim','hub')
    if wheel and not any(x>0 and y<0 for x,y,z in coords): continue
    vertices,faces=groups.setdefault(group,([],[]))
    offset=len(vertices)
    vertices.extend(coords)
    for poly in mesh.polygons:
        ids=list(poly.vertices)
        if wheel and coords[ids[0]][0]<0: continue
        faces.append(tuple(offset+i for i in ids))

bpy.ops.wm.read_factory_settings(use_empty=True)
# Scale the body to the same collision envelope as the previous player car.
# Keep tires circular and center the rotating parts on their actual axle.
def bounds(group):
    return [Vector([fn(p[i] for p in groups[group][0]) for i in range(3)]) for fn in (min,max)]

low,high=bounds('paint')
width={'y':.519,'three':218.32,'x':1.253,'truck':1.844}[model]
scale=Vector((1.92/width,4.61/(high.y-low.y),{'y':3.57,'three':.00955,'truck':.96,'x':1.536}[model]))
center=Vector((0,(low.y+high.y)/2,0))
for group,(verts,faces) in groups.items():
    mesh=bpy.data.meshes.new(group)
    mesh.from_pydata(verts,[],faces)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    for v in bm.verts: v.co=(v.co-center)*scale
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00015)
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj=bpy.data.objects.new(group,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    target={'paint':18000,'glass':3500,'trim':9000,'tire':1900,'rim':2800,
            'hub':800,'head':1400,'tail':2400,'chrome':2800}[group]
    if len(mesh.polygons)>target:
        dec=obj.modifiers.new('Game detail','DECIMATE')
        dec.ratio=target/len(mesh.polygons)
        bpy.ops.object.modifier_apply(modifier=dec.name)
    for poly in mesh.polygons: poly.use_smooth=True
    mesh.set_sharp_from_angle(angle=.68)
    print(group,len(mesh.polygons),[round(v,3) for v in obj.dimensions],flush=True)
bpy.ops.export_scene.gltf(filepath=str(Path('dist/assets/models/ev',model+'.glb').resolve()),
    export_format='GLB',export_materials='NONE',export_animations=False,export_yup=True)
