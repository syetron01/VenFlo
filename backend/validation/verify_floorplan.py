"""Reproducible architecture fixtures, native routing and export diagnostics.

Run from backend: .venv/Scripts/python.exe validation/verify_floorplan.py OUTPUT_DIR
Writes one three-page PDF plus compiler timings. Does not access a database or AI.
"""
import json
import sys
from pathlib import Path
from time import perf_counter
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from app.floorplan import compile_floorplan
from app.simulation.flow_canvas import flow_snapshot_drawing
from reportlab.pdfgen.canvas import Canvas
from reportlab.graphics import renderPDF
from reportlab.lib.pagesizes import A4,landscape
from floorplan_reference_cases import cases


def dense_grid(count=22):
    graph={'nodes':[],'walls':[],'spaces':[],'openings':[],'features':[],'groups':[],'dimensions':[]}
    for y in range(count+1):
        for x in range(count+1):graph['nodes'].append({'id':f'n{x}-{y}','x':x*3,'y':y*3})
    for y in range(count+1):
        for x in range(count):
            key=f'h{x}-{y}';graph['walls'].append({'id':key,'start':f'n{x}-{y}','end':f'n{x+1}-{y}','thickness':.15})
            if 0<y<count:graph['openings'].append({'id':f'{key}-door','wall_id':key,'position':1.5,'width':1.2})
    for x in range(count+1):
        for y in range(count):
            key=f'v{x}-{y}';graph['walls'].append({'id':key,'start':f'n{x}-{y}','end':f'n{x}-{y+1}','thickness':.15})
            if 0<x<count:graph['openings'].append({'id':f'{key}-door','wall_id':key,'position':1.5,'width':1.2})
    return {'width':count*3,'height':count*3,'floorplan':graph}


if __name__=='__main__':
    folder=Path(sys.argv[1]);folder.mkdir(parents=True,exist_ok=True)
    pdf=folder/'floorplan-export-verification.pdf';page_size=landscape(A4);canvas=Canvas(str(pdf),pagesize=page_size);timings={}
    for name,case in cases().items():
        start=perf_counter();geometry=compile_floorplan(case['floorplan'],case['width'],case['height'])
        timings[name]={'compile_ms':round((perf_counter()-start)*1000,1),'spaces':len(geometry['floorplan']['spaces']),'exterior_openings':len(geometry['doors'])}
        canvas.setFont('Helvetica-Bold',14);canvas.drawString(30,page_size[1]-30,name+' — structural rendering fixture')
        canvas.setFont('Helvetica',8);canvas.drawString(30,page_size[1]-46,'Manually specified feature fixture. Not a measured reconstruction of the supplied image.')
        drawing=flow_snapshot_drawing(geometry,width_pt=page_size[0]-100,max_height_pt=page_size[1]-105)
        renderPDF.draw(drawing,canvas,50,28);canvas.showPage()
    canvas.save()
    dense=dense_grid();start=perf_counter();geometry=compile_floorplan(dense['floorplan'],dense['width'],dense['height'])
    timings['dense_1012_walls']={'compile_ms':round((perf_counter()-start)*1000,1),'walls':len(geometry['floorplan']['walls']),'spaces':len(geometry['floorplan']['spaces']),'openings':len(geometry['floorplan']['openings'])}
    (folder/'floorplan-verification.json').write_text(json.dumps(timings,indent=2),encoding='utf-8')
    print(json.dumps(timings,indent=2))
