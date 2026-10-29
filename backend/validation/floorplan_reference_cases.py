"""Small, manually specified feature fixtures inspired by the three references.

These are engineering fixtures, not claims to reproduce or measure the supplied
images. Centreline dimensions intentionally differ from clear usable room area.
"""
from copy import deepcopy


def divided_halls(width=28,hall_depth=16,foyer_depth=4,division=14):
    height=hall_depth+foyer_depth
    coords={'a':(0,0),'b':(division,0),'c':(width,0),'d':(width,hall_depth),'e':(width,height),'f':(0,height),'g':(0,hall_depth),'h':(division,hall_depth)}
    graph={'nodes':[{'id':key,'x':x,'y':y} for key,(x,y) in coords.items()],
        'walls':[{'id':key,'start':a,'end':b,'thickness':.2,'kind':kind,'state':'deployed'} for key,a,b,kind in
          [('top-a','a','b','fixed'),('top-b','b','c','fixed'),('right','c','e','fixed'),('bottom','e','f','fixed'),('left','f','a','fixed'),('hall-a','g','h','fixed'),('hall-b','h','d','fixed'),('divider','b','h','movable')]],
        'openings':[{'id':'a-foyer','wall_id':'hall-a','position':division/2,'width':2,'kind':'door','style':'double'},
          {'id':'b-foyer','wall_id':'hall-b','position':(width-division)/2,'width':2,'kind':'door','style':'double'},
          {'id':'entry','wall_id':'bottom','position':width*.3,'width':2,'kind':'door','type':'entrance','style':'double'},
          {'id':'exit','wall_id':'bottom','position':width*.8,'width':1.8,'kind':'door','type':'exit','style':'double'}],
        'spaces':[{'id':'hall-a','name':'Grand Hall A','seed':[division/2,hall_depth/2],'use':'event','active':True},
          {'id':'hall-b','name':'Grand Hall B','seed':[(division+width)/2,hall_depth/2],'use':'event','active':True},
          {'id':'foyer','name':'Pre-function / Foyer','seed':[width/2,hall_depth+foyer_depth/2],'use':'foyer','active':True}],
        'features':[],'groups':[{'id':'ab','name':'A+B','members':['hall-a','hall-b']}],
        'dimensions':[{'text':f'{division:g} m · drawing centreline fixture','start':[0,hall_depth-.8],'end':[division,hall_depth-.8],'basis':'drawing'}]}
    return {'width':width,'height':height,'floorplan':graph}


def cases():
    halls=divided_halls()
    for i,(x,y) in enumerate([(14,0),(0,8),(28,8),(14,20)]):
        halls['floorplan']['features'].append({'id':f'pier-{i}','name':'Perimeter pier','kind':'pier','points':[[x-.25,y-.25],[x+.25,y-.25],[x+.25,y+.25],[x-.25,y+.25]],'walkable':False})
    ballroom=divided_halls(26.5176,14.9352,3.048,8.8392)
    ballroom['floorplan']['spaces'][0]['name']='Naha Bay';ballroom['floorplan']['spaces'][1]['name']='Ballroom / Alava & Neets Bays'
    ballroom['floorplan']['spaces'][2]['name']='Gallery corridor'
    ballroom['floorplan']['dimensions']=[{'text':"49′ × 87′ · source extent (feet)",'start':[.5,1],'end':[26,1],'basis':'drawing'}]
    # A service/support room closed to the event; an angled partition tests
    # irregular room outlines without inventing exterior exits.
    g=ballroom['floorplan'];g['nodes'] += [{'id':'s1','x':18,'y':0},{'id':'s2','x':18,'y':3},{'id':'s3','x':23,'y':4},{'id':'s4','x':26.5176,'y':4}]
    g['walls'] += [{'id':f'service-{i}','start':a,'end':b,'thickness':.15} for i,(a,b) in enumerate([('s1','s2'),('s2','s3'),('s3','s4')])]
    g['spaces'].append({'id':'service','name':'Storage / Service','seed':[24,2],'use':'support','active':False})
    function=divided_halls(18,10,6,8)
    function['floorplan']['spaces'][0]['name']='宴会場 B / Room B';function['floorplan']['spaces'][1]['name']='宴会場 A / Room A';function['floorplan']['spaces'][2]['name']='ホワイエ / Foyer'
    function['floorplan']['features']=[{'id':'stage','name':'ステージ / Stage','kind':'stage','points':[[16.2,2],[17.8,2],[17.8,8],[16.2,8]],'walkable':False,'height':.6},
      {'id':'pier','name':'Pier','kind':'pier','points':[[7.7,9.7],[8.3,9.7],[8.3,10.3],[7.7,10.3]],'walkable':False}]
    function['floorplan']['dimensions']=[{'text':'A+B · 幅10m × 長さ18m','start':[1,1],'end':[17,1],'basis':'drawing'},
      {'text':'Foyer 6m × 18m · source label','start':[1,14],'end':[17,14],'basis':'drawing'}]
    return {'Grand halls':halls,'Ballroom and service':ballroom,'Function rooms and foyer':function}
