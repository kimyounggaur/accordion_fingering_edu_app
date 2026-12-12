"""Run with blender -b --factory-startup --python source/render_instrument.py.
Optional -- preview [shot names] produces quick Cycles previews in a temporary
folder, leaving the production image files untouched."""
import bpy
from mathutils import Vector
from pathlib import Path
import sys, tempfile, os

ROOT=Path(__file__).resolve().parents[1]
ARGS=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
preview='preview' in ARGS
OUT=Path(tempfile.gettempdir())/'audit3d' if preview else ROOT/'asset-pack/png/renders/instrument'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=24
bpy.ops.import_scene.gltf(filepath=str(ROOT/'public/assets/accordion-3d-r1/glb/accordion.glb'))
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.render.threads_mode='FIXED'
scene.render.threads=int(os.environ.get('ACCORDION_RENDER_THREADS',6))
scene.cycles.samples=8 if preview else int(os.environ.get('ACCORDION_SAMPLES',12))
scene.cycles.max_bounces=4
scene.cycles.diffuse_bounces=1
scene.cycles.glossy_bounces=2
scene.cycles.transmission_bounces=1
scene.cycles.use_denoising=False
scene.cycles.use_adaptive_sampling=False
scene.render.use_persistent_data=True
scene.render.film_transparent=True
scene.render.resolution_x=scene.render.resolution_y=620 if preview else 1600
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.image_settings.color_depth='8'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Softbox')
scene.world.color=(0.43,0.45,0.49)

def blender_point(pt):
    # The glTF importer changes from +Y up to +Z up.
    return Vector((pt[0],-pt[2],pt[1]))

def panel(name,location,power,color,width,height):
    d=bpy.data.lights.new(name,'AREA')
    d.energy=power
    d.shape='RECTANGLE'
    d.size=width
    d.size_y=height
    d.color=color
    obj=bpy.data.objects.new(name,d)
    scene.collection.objects.link(obj)
    obj.location=blender_point(location)
    obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()

panel('Large neutral key',(-.44,.53,.95),12,(1,.94,.87),.8,1.0)
panel('Vertical softbox',(.82,.30,.43),8,(.82,.92,1),.25,1.4)
panel('Rear contour',(-.72,.64,-.5),16,(.83,.94,1),.65,.82)
panel('Low fill',(.50,-.63,-.44),6,(1,.86,.75),.42,.7)
camera=bpy.data.cameras.new('Product')
camera.type='ORTHO'
obj=bpy.data.objects.new('StudioCamera',camera)
scene.collection.objects.link(obj)
scene.camera=obj
obj.data.clip_start=.01
obj.data.clip_end=15

def take(name,view,t=0,crop=None,up='Y'):
    if ARGS and name not in ARGS and set(ARGS)!={'preview'}: return
    scene.frame_set(round(24*t))
    bpy.context.view_layer.update()
    # For top views make the front of the instrument point down on the plate.
    ray=blender_point(view).normalized()
    q=(-ray).to_track_quat('-Z',up)
    obj.rotation_euler=q.to_euler()
    if crop:
        centre=blender_point(crop[:3])
        span=crop[3]
    else:
        inv=q.inverted()
        deps=bpy.context.evaluated_depsgraph_get()
        corners=[]
        for source in scene.objects:
            if source.type!='MESH' or source.hide_render or source.name.startswith('Icosphere'): continue
            ob=source.evaluated_get(deps)
            corners.extend(inv@(ob.matrix_world@Vector(p)) for p in ob.bound_box)
        lo=Vector(tuple(min(p[k] for p in corners) for k in range(3)))
        hi=Vector(tuple(max(p[k] for p in corners) for k in range(3)))
        centre=q@((hi+lo)*.5)
        span=max((hi-lo)[:2])*1.13
    camera.ortho_scale=span
    obj.location=centre+ray*2.2
    scene.render.filepath=str(OUT/('acc_'+name+'.png'))
    bpy.ops.render.render(write_still=True)

take('front_closed',(0,0,1))
take('front_open',(0,0,1),.5)
take('back',(0,0,-1))
take('side_treble',(-1,0,0))
take('side_bass',(1,0,0))
take('top',(0,1,.02),.25)
take('hero_treble',(-.73,.4,1),.375)
take('hero_bass',(.78,.40,1),.375)
take('detail_keyboard',(-.70,.32,1),0,(-.164,.104,.067,.235))
take('detail_bassboard',(.34,.26,1),0,(.172,.04,.095,.258))
take('detail_bellows',(.12,.69,1),.75,(.18,.125,.09,.282))
take('detail_grille',(-.26,-.12,1),0,(-.058,.153,.094,.221))
take('detail_strap_air',(.58,.45,1),0,(.172,.091,.071,.269))
