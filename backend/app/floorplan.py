"""Single-floor wall topology compiled into the existing venue geometry contract.

The editable graph is authoritative. Polygons, adjacency, wall solids and legacy
exit segments are regenerated on every structural save, never trusted as input.
"""
from __future__ import annotations

import copy
import hashlib
import json
import math
import re

from shapely.geometry import LineString, Point, Polygon, box, mapping, shape
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

USES = {"event", "corridor", "foyer", "support", "outdoor"}
TOL = .005


def finite(value, label="Coordinate"):
    if isinstance(value, bool): raise ValueError(f"{label} must be a finite number.")
    try: result = float(value)
    except (TypeError, ValueError): raise ValueError(f"{label} must be a finite number.") from None
    if not math.isfinite(result): raise ValueError(f"{label} must be a finite number.")
    return result


def ident(value, label):
    if not isinstance(value,str) or not value.strip() or len(value)>120:
        raise ValueError(f"{label} needs an ID of 1–120 characters.")
    return value.strip()


def records(value, label, maximum):
    if not isinstance(value,list) or len(value)>maximum:
        raise ValueError(f"{label} must be a list of at most {maximum} items.")
    seen=set()
    for entry in value:
        if not isinstance(entry,dict): raise ValueError(f"Every {label} item must be an object.")
        key=ident(entry.get('id'),label)
        if key in seen: raise ValueError(f"Duplicate {label} ID: {key}.")
        seen.add(key)
    return value


def xy(value):
    if not isinstance(value,(list,tuple)) or len(value)!=2: raise ValueError("Points need X and Y coordinates.")
    return [round(finite(v),4) for v in value]


def polygons(geometry):
    if geometry.is_empty: return []
    return [geometry] if geometry.geom_type=='Polygon' else [p for p in geometry.geoms if p.geom_type=='Polygon']


def mesh(geometry):
    # GeoJSON is JSON serializable and supports holes and disconnected display
    # domains. Native simulation still checks connectivity of the active floor.
    return mapping(geometry)


def normalize_graph(source, width, height):
    if not isinstance(source,dict): raise ValueError("Floor plan must be an object.")
    source=copy.deepcopy(source)
    nodes=[];lookup={};buckets={};aliases={}
    for entry in records(source.get('nodes',[]),'node',10000):
        key=entry['id'];x,y=xy([entry.get('x'),entry.get('y')])
        if not 0<=x<=width or not 0<=y<=height: raise ValueError("Wall nodes must stay inside the overall dimensions.")
        bucket=(round(x/TOL),round(y/TOL));near=None
        for dx in (-1,0,1):
            for dy in (-1,0,1):
                for candidate in buckets.get((bucket[0]+dx,bucket[1]+dy),[]):
                    if math.dist((x,y),lookup[candidate])<=TOL: near=candidate;break
        if near: aliases[key]=near;continue
        lookup[key]=[x,y];aliases[key]=key;nodes.append({'id':key,'x':x,'y':y});buckets.setdefault(bucket,[]).append(key)
    walls=[];wall_alias={};pairs={}
    for entry in records(source.get('walls',[]),'wall',4000):
        a,b=aliases.get(entry.get('start')),aliases.get(entry.get('end'))
        if not a or not b or a==b or math.dist(lookup[a],lookup[b])<.05-1e-6:
            raise ValueError(f"Wall {entry['id']} needs two distinct existing nodes at least 0.05 m apart.")
        thickness=finite(entry.get('thickness',.2),'Wall thickness')
        if not .05<=thickness<=2: raise ValueError("Wall thickness must be 0.05–2 m.")
        kind=entry.get('kind','fixed');state=entry.get('state','deployed')
        if kind not in ('fixed','movable') or state not in ('deployed','retracted'):
            raise ValueError("Walls are fixed/movable and deployed/retracted.")
        pair=tuple(sorted((a,b)))
        locks={}
        if entry.get('length_locked') is True:
            length=finite(entry.get('locked_length',math.dist(lookup[a],lookup[b])),'Locked wall length')
            if length<.05 or abs(math.dist(lookup[a],lookup[b])-length)>.0003:
                raise ValueError('Unlock the wall length before changing it.')
            locks.update(length_locked=True,locked_length=length)
        if entry.get('position_locked') is True:
            locked_line=entry.get('locked_line',[lookup[a],lookup[b]])
            if not isinstance(locked_line,list) or len(locked_line)!=2:raise ValueError('A locked wall position needs two reference points.')
            locked_line=[xy(p) for p in locked_line];axis=LineString(locked_line)
            if axis.length<.05:raise ValueError('A locked wall position needs a valid reference line.')
            dx=locked_line[1][0]-locked_line[0][0];dy=locked_line[1][1]-locked_line[0][1]
            if any(abs(dx*(p[1]-locked_line[0][1])-dy*(p[0]-locked_line[0][0]))/axis.length>.0003 for p in [lookup[a],lookup[b]]):
                raise ValueError('Unlock the wall position before moving or tilting it.')
            locks.update(position_locked=True,locked_line=locked_line)
        if pair in pairs:
            previous=pairs[pair]
            if abs(previous['thickness']-thickness)>TOL or previous['kind']!=kind or previous['state']!=state:
                raise ValueError("Duplicate shared walls disagree about thickness or state. Merge them first.")
            wall_alias[entry['id']]=(previous['id'],previous['start']!=a)
            previous.update(locks)
            continue
        alignment=entry.get('alignment','center')
        if alignment not in ('center','outside'):raise ValueError('Wall alignment must be center or outside.')
        arc_id=entry.get('arc_id')
        wall={'id':entry['id'],'start':a,'end':b,'thickness':thickness,'kind':kind,'state':state,'alignment':alignment,**({'arc_id':ident(arc_id,'Arc')} if arc_id else {}),**locks}
        walls.append(wall);pairs[pair]=wall;wall_alias[entry['id']]=(wall['id'],False)
    by_wall={w['id']:w for w in walls}
    openings=[]
    for entry in records(source.get('openings',[]),'opening',2000):
        alias=wall_alias.get(entry.get('wall_id'))
        if not alias: raise ValueError("An opening references a missing wall.")
        wall=by_wall[alias[0]];length=math.dist(lookup[wall['start']],lookup[wall['end']])
        position=finite(entry.get('position'),'Opening position');clear=finite(entry.get('width'),'Clear width')
        if alias[1]: position=length-position
        if clear<.1 or position-clear/2<-.0001 or position+clear/2>length+.0001:
            raise ValueError(f"Opening {entry['id']} must fit fully on its wall and be at least 0.1 m wide.")
        kind=entry.get('kind','door');role=entry.get('type','standard')
        if kind not in ('door','window','passage') or role not in ('entrance','exit','standard'):
            raise ValueError("Choose a door, window or passage and a valid operating role.")
        opening_height=finite(entry.get('height',1.2 if kind=='window' else 2),'Opening height')
        if not .1<=opening_height<=20:raise ValueError("Opening height must be 0.1–20 m.")
        style=entry.get('style','single');hinge=entry.get('hinge','left');swing=entry.get('swing','inward')
        if style not in ('single','double','sliding') or hinge not in ('left','right') or swing not in ('inward','outward'):
            raise ValueError("Unsupported door style, hinge or swing.")
        if alias[1]:hinge='right' if hinge=='left' else 'left'
        openings.append({'id':entry['id'],'wall_id':wall['id'],'position':round(position,4),'width':clear,'height':opening_height,
                         'kind':kind,'type':role,'style':style,'hinge':hinge,'swing':swing,'usable':entry.get('usable',True) is not False})
    openings_by_wall={w['id']:[] for w in walls}
    for opening in openings:openings_by_wall[opening['wall_id']].append(opening)
    for wall in walls:
        spans=sorted((o['position']-o['width']/2,o['position']+o['width']/2) for o in openings_by_wall[wall['id']])
        if any(a[1]>b[0]+1e-6 for a,b in zip(spans,spans[1:])):
            raise ValueError("Openings on the same wall overlap. Merge or move them.")
    # Detached-room moves must not leave unused corners behind as invisible
    # split points when the room is placed against a different wall later.
    used_nodes={key for wall in walls for key in (wall['start'],wall['end'])}
    nodes=[node for node in nodes if node['id'] in used_nodes]
    lookup={key:p for key,p in lookup.items() if key in used_nodes}
    buckets={bucket:[key for key in keys if key in used_nodes] for bucket,keys in buckets.items()}
    # Split at explicit/implicit junctions. STRtree bounds work avoids scanning
    # every wall against every other wall on each committed edit.
    lines=[LineString([lookup[w['start']],lookup[w['end']]]) for w in walls]
    tree=STRtree(lines);new_walls=[];new_openings=[];coords={tuple(v):k for k,v in lookup.items()}
    original_points=[Point(p) for p in lookup.values()];point_tree=STRtree(original_points)
    def node_at(p):
        p=tuple(round(v,4) for v in p)
        if p not in coords:
            bucket=(round(p[0]/TOL),round(p[1]/TOL));near=[]
            for dx in (-1,0,1):
                for dy in (-1,0,1):
                    near.extend(key for key in buckets.get((bucket[0]+dx,bucket[1]+dy),[]) if math.dist(p,lookup[key])<=TOL)
            if near:coords[p]=min(near,key=lambda key:math.dist(p,lookup[key]));return coords[p]
            key=f"junction-{p[0]}-{p[1]}"
            while key in lookup:key+='-new'
            coords[p]=key;lookup[key]=list(p);nodes.append({'id':key,'x':p[0],'y':p[1]});buckets.setdefault(bucket,[]).append(key)
        return coords[p]
    used_segments={};reserved_wall_ids={wall['id'] for wall in walls}
    for index,wall in enumerate(walls):
        line=lines[index];cuts={0.,line.length}
        for point_index in point_tree.query(line.buffer(TOL)):
            point=original_points[int(point_index)]
            if line.distance(point)<=TOL:cuts.add(line.project(point))
        for j in tree.query(line):
            if int(j)==index:continue
            intersection=line.intersection(lines[int(j)])
            for p in ([intersection] if intersection.geom_type=='Point' else getattr(intersection,'geoms',[])):
                if p.geom_type=='Point':cuts.add(line.project(p))
            if intersection.geom_type=='LineString' and intersection.length>TOL:
                for p in intersection.coords:cuts.add(line.project(Point(p)))
        cuts=sorted(cuts);parts=[]
        if len(cuts)>2 and wall.get('length_locked'):
            raise ValueError('Unlock the wall length before adding a corner or junction.')
        for i,(lo,hi) in enumerate(zip(cuts,cuts[1:])):
            if hi-lo<TOL:continue
            if hi-lo<.05-1e-6:raise ValueError('Keep wall junctions at least 0.05 m apart.')
            a,b=node_at(line.interpolate(lo).coords[0]),node_at(line.interpolate(hi).coords[0]);pair=tuple(sorted((a,b)))
            if pair in used_segments:
                part=used_segments[pair]
                if any(w.get('length_locked') or w.get('position_locked') for w in [part,wall]):
                    raise ValueError('Unlock overlapping walls before merging their geometry.')
                if abs(part['thickness']-wall['thickness'])>TOL or part['state']!=wall['state']:
                    raise ValueError("Overlapping walls disagree about thickness/state.")
            else:
                key=wall['id']
                if len(cuts)>2 and i>0:
                    key=f"{wall['id'][:98]}-split-{i}"
                    if key in reserved_wall_ids:
                        digest=hashlib.sha256(f"{wall['id']}:{a}:{b}".encode()).hexdigest()[:12]
                        key=f"{wall['id'][:85]}-split-{i}-{digest}"
                        serial=0
                        while key in reserved_wall_ids:
                            serial+=1;key=f"{wall['id'][:80]}-split-{i}-{digest}-{serial}"
                    reserved_wall_ids.add(key)
                part={**wall,'id':key,'start':a,'end':b};new_walls.append(part);used_segments[pair]=part
            parts.append((lo,hi,part,a))
        for opening in openings_by_wall[wall['id']]:
            fits=[p for p in parts if opening['position']-opening['width']/2>=p[0]-1e-5 and opening['position']+opening['width']/2<=p[1]+1e-5]
            if not fits:raise ValueError("A wall junction crosses an opening. Move the opening or junction.")
            lo,hi,part,a=fits[0];position=opening['position']-lo
            if part['start']!=a:position=hi-lo-position
            item={**opening,'wall_id':part['id'],'position':round(position,4)}
            if part['start']!=a:item['hinge']='right' if item['hinge']=='left' else 'left'
            duplicate=next((o for o in new_openings if o['wall_id']==item['wall_id'] and abs(o['position']-position)<TOL),None)
            if duplicate:
                if abs(duplicate['width']-item['width'])>TOL or duplicate['type']!=item['type'] or duplicate['kind']!=item['kind']:
                    raise ValueError("Duplicate shared-wall openings disagree. Review their width and role.")
            else:new_openings.append(item)
    if len({w['id'] for w in new_walls})!=len(new_walls):raise ValueError("Wall split IDs conflict. Rename the affected wall.")
    spaces=[]
    for entry in records(source.get('spaces',[]),'space',1000):
        use=entry.get('use','event')
        if use not in USES:raise ValueError("Space use must be event, corridor, foyer, support or outdoor.")
        seed=xy(entry.get('seed'))
        spaces.append({'id':entry['id'],'name':str(entry.get('name') or 'Unnamed space')[:150],'seed':seed,'use':use,
                       'active':entry.get('active',use not in ('support','outdoor')) is True,
                       'occupancy_class':entry.get('occupancy_class')})
    features=[]
    for entry in records(source.get('features',[]),'feature',1000):
        points=[xy(p) for p in entry.get('points',[])]
        poly=Polygon(points) if len(points)>=3 else Polygon()
        if len(points)>128 or not poly.is_valid or poly.area<.0025:raise ValueError("Fixed features need a valid polygon of 3–128 corners.")
        if any(not -2<=x<=width+2 or not -2<=y<=height+2 for x,y in points):raise ValueError("Fixed features must be near the venue footprint.")
        kind=entry.get('kind','column')
        if kind not in ('column','pier','obstacle','stage','ramp'):raise ValueError("Unsupported fixed feature type.")
        features.append({'id':entry['id'],'name':str(entry.get('name') or kind)[:150],'kind':kind,'points':points,
                         'walkable':entry.get('walkable',False) is True,'height':max(0,finite(entry.get('height',0)))})
    groups=[]
    for entry in records(source.get('groups',[]),'group',100):
        members=entry.get('members',[])
        if not isinstance(members,list) or not members or len(members)>1000:raise ValueError("Space groups need member IDs.")
        groups.append({'id':entry['id'],'name':str(entry.get('name') or 'Space group')[:150],'members':list(dict.fromkeys(members))})
    dimensions=source.get('dimensions',[])
    if not isinstance(dimensions,list) or len(dimensions)>500:raise ValueError("Too many dimension annotations.")
    clean_dimensions=[]
    for d in dimensions:
        if not isinstance(d,dict):raise ValueError("Dimension annotations must be objects.")
        clean_dimensions.append({'text':str(d.get('text',''))[:150],'start':xy(d['start']),'end':xy(d['end']),
                                 'basis':d.get('basis','drawing') if d.get('basis') in ('drawing','estimated','edited') else 'drawing'})
    floor_color=source.get('floor_color','#FFFFFF')
    if not isinstance(floor_color,str) or not re.fullmatch(r'#[0-9a-fA-F]{6}',floor_color):raise ValueError('Choose a valid six-digit floor color.')
    result={'nodes':nodes,'walls':new_walls,'openings':new_openings,'spaces':spaces,'features':features,'groups':groups,'dimensions':clean_dimensions,'floor_color':floor_color.upper()}
    # Private source reference is never copied into the public compiled boundary.
    if isinstance(source.get('reference'),dict):
        ref=source['reference'];url=ref.get('url','')
        if not isinstance(url,str) or not url.startswith('/capture/media/'):raise ValueError("Use a private captured blueprint as reference.")
        result['reference']={'url':url,**{k:finite(ref.get(k,v)) for k,v in [('x',0),('y',0),('width',width),('height',height),('rotation',0)]}}
    return result


def compile_floorplan(source, width, height):
    width,height=finite(width),finite(height)
    if not .1<=width<=500 or not .1<=height<=500:raise ValueError("Overall dimensions must be 0.1–500 metres.")
    graph=normalize_graph(source,width,height);nodes={n['id']:(n['x'],n['y']) for n in graph['nodes']}
    if not graph['walls']:
        if graph['spaces']:
            raise ValueError(f"Space {graph['spaces'][0]['name']} needs its label point inside one enclosed room.")
        if graph['groups']:
            raise ValueError("A space group references a missing room.")
        if source.get('target_space_id'):
            raise ValueError("Placement target references a missing space or group.")
        empty=Polygon()
        architecture={'walls':[],'openings':[],'spaces':[],'features':graph['features'],'groups':[],'floor_color':graph['floor_color'],
                      'dimensions':graph['dimensions'],'adjacency':[],'notes':['Draw a room or outer wall loop to create floor space.']}
        boundary={'kind':'polygon','points':[],'footprint':mesh(empty),'walkable':mesh(empty),'placement':mesh(empty),'architecture':architecture}
        boundary['revision']=hashlib.sha256(json.dumps({'width':width,'height':height,'graph':{k:v for k,v in graph.items() if k!='reference'}},sort_keys=True,separators=(',',':')).encode()).hexdigest()
        return {'format':3,'width':width,'height':height,'floorplan':graph,'boundary':boundary,'doors':[],'windows':[],
                'columns':[],'partitions':[],'spaces':[]}
    lines=[LineString([nodes[w['start']],nodes[w['end']]]) for w in graph['walls']]
    faces=sorted(polygonize(unary_union(lines)),key=lambda p:(round(p.bounds[1],4),round(p.bounds[0],4),-p.area))
    if not faces:raise ValueError("Close the outer wall loop to create floor space.")
    footprint=unary_union(faces)
    # Rooms may be arranged separately while the planner positions and joins
    # them. Keep every component in authoritative meshes; simulation readiness
    # separately checks whether the active walkable floor is connected.
    if footprint.geom_type not in ('Polygon','MultiPolygon'):raise ValueError("Close each room outline before continuing.")
    if any(not footprint.buffer(.01).covers(line) for line in lines):raise ValueError("Walls must lie on or inside the closed floor outline.")
    assigned={};notes=[];face_tree=STRtree(faces)
    if footprint.geom_type=='MultiPolygon':notes.append('Separate rooms are retained in the plan. Connect their active walkable areas before running one simulation.')
    for meta in graph['spaces']:
        seed=Point(meta['seed']);candidates=[int(i) for i in face_tree.query(seed) if faces[int(i)].contains(seed)]
        if not candidates:
            # A new divider may pass through an existing room's label point.
            # Keep the label in one adjacent face rather than making a valid
            # wall-drawing action depend on editing an internal seed coordinate.
            touching=[int(i) for i in face_tree.query(seed.buffer(TOL)) if faces[int(i)].distance(seed)<=TOL and int(i) not in assigned]
            if touching:
                chosen=max(touching,key=lambda i:faces[i].area);p=faces[chosen].representative_point();meta['seed']=[p.x,p.y];candidates=[chosen]
        if len(candidates)!=1:raise ValueError(f"Space {meta['name']} needs its label point inside one enclosed room.")
        i=candidates[0]
        if i in assigned:raise ValueError("Two space labels refer to the same room. Use a space group for A+B.")
        assigned[i]=meta
    spaces=[]
    assigned_ids={s['id'] for s in assigned.values()}
    for i,face in enumerate(faces):
        p=face.representative_point();key=f'space-{i+1}'
        while key in assigned_ids:key+='-new'
        meta=assigned.get(i,{'id':key,'name':f'Space {i+1}','seed':[p.x,p.y],'use':'event','active':True,'occupancy_class':None})
        spaces.append({**meta,'polygon':mesh(face),'label_point':[p.x,p.y]})
    if len({s['id'] for s in spaces})!=len(spaces):raise ValueError("Space IDs conflict with automatically discovered rooms. Rename the space.")
    graph['spaces']=[{k:v for k,v in s.items() if k not in ('polygon','label_point','area')} for s in spaces]
    for group in graph['groups']:
        if not all(key in {s['id'] for s in spaces} for key in group['members']):raise ValueError("A space group references a missing room.")
    space_shapes={s['id']:shape(s['polygon']) for s in spaces}
    space_tree=STRtree([space_shapes[s['id']] for s in spaces])
    def space_at(probe):
        return next((spaces[int(i)] for i in space_tree.query(probe) if space_shapes[spaces[int(i)]['id']].covers(probe)),None)
    openings_by_wall={w['id']:[] for w in graph['walls']}
    for opening in graph['openings']:openings_by_wall[opening['wall_id']].append(opening)
    by_wall={w['id']:w for w in graph['walls']};render_walls=[];wall_solids=[];openings=[]
    for wall in graph['walls']:
        a,b=nodes[wall['start']],nodes[wall['end']];line=LineString([a,b]);length=line.length
        body=line.buffer(wall['thickness']/2,cap_style=2,join_style=2)
        if wall['alignment']=='outside' and not footprint.boundary.buffer(.001).covers(line):
            # A former perimeter becomes a shared partition when rooms join.
            wall['alignment']='center'
        if wall['alignment']=='outside':
            body=line.buffer(wall['thickness'],cap_style=2,join_style=2).difference(footprint)
        visual=body;voids=[];window_voids=[]
        ux,uy=(b[0]-a[0])/length,(b[1]-a[1])/length
        for opening in openings_by_wall[wall['id']]:
            center=[a[0]+ux*opening['position'],a[1]+uy*opening['position']];half=opening['width']/2
            segment=[center[0]-ux*half,center[1]-uy*half,center[0]+ux*half,center[1]+uy*half]
            gap=LineString([segment[:2],segment[2:]]).buffer(wall['thickness']+.02,cap_style=2)
            if opening['kind']=='window':window_voids.append(gap)
            elif opening['usable']:voids.append(gap)
            else:window_voids.append(gap)
            side=[]
            for sign in (1,-1):
                probe=Point(center[0]-uy*sign*max(.02,wall['thickness']*.6),center[1]+ux*sign*max(.02,wall['thickness']*.6))
                side.append(space_at(probe))
            indoor=[(index,s) for index,s in enumerate(side) if s and s['use']!='outdoor']
            external=len(indoor)==1 and (side[1-indoor[0][0]] is None or side[1-indoor[0][0]]['use']=='outdoor')
            # Stable side reference when a wall is reversed or shared-wall
            # duplicates are merged. The physical swing stays on the same side.
            reference=min(indoor,key=lambda pair:pair[1]['id']) if indoor else None
            sign=1 if reference is None or reference[0]==0 else -1
            openings.append({**opening,'segment':segment,'normal':[-uy*sign,ux*sign],'space_ids':[s['id'] if s else None for s in side],
                             'external':external,'position':opening['position']})
        if voids:body=body.difference(unary_union(voids))
        if voids or window_voids:visual=visual.difference(unary_union(voids+window_voids))
        retracted=wall['kind']=='movable' and wall['state']=='retracted'
        if not retracted:wall_solids.append(body)
        render_walls.append({**wall,'a':list(a),'b':list(b),'solids':[mesh(p) for p in polygons(visual)],'retracted':retracted})
        if retracted:
            mid=line.interpolate(.5,normalized=True);normal=(-uy,ux)
            sides=[]
            for sign in (1,-1):
                probe=Point(mid.x+normal[0]*.05*sign,mid.y+normal[1]*.05*sign)
                found=space_at(probe);sides.append(found['id'] if found else None)
            openings.append({'id':f"{wall['id']}-retracted",'wall_id':wall['id'],'kind':'passage','type':'standard','width':length,'position':length/2,
                             'segment':[*a,*b],'normal':list(normal),'space_ids':sides,'external':False,'usable':True,'style':'sliding','hinge':'left','swing':'inward'})
    by_node={n['id']:[] for n in graph['nodes']}
    for rw in render_walls:
        if not rw['retracted'] and rw['solids']:
            by_node[rw['start']].append((rw,0))
            by_node[rw['end']].append((rw,1))
    for nid,inc in by_node.items():
        if len(inc)<2:continue
        pt=Point(nodes[nid])
        radius=max(rw['thickness'] for rw,_ in inc)*1.1
        disk=pt.buffer(radius)
        pieces=[]
        for rw,_ in inc:
            for solid in rw['solids']:
                part=shape(solid).intersection(disk)
                if not part.is_empty:pieces.append(part)
        if len(pieces)>=2:
            cap=unary_union(pieces).convex_hull
            if cap.geom_type=='Polygon' and cap.area>1e-6:
                inc[0][0]['solids'].append(mesh(cap))
    solids=list(wall_solids)
    for feature in graph['features']:
        poly=Polygon(feature['points'])
        if not footprint.intersects(poly):notes.append(f"{feature['name']}: outside the current indoor outline; retained as drawing context and excluded from floor area.")
        if not feature['walkable']:solids.append(poly)
        if feature['kind']=='stage' and feature['walkable']:
            notes.append(f"{feature['name']}: stage access is represented in 2D; verify its access and height.")
    for space in spaces:
        if not space['active'] or space['use']=='outdoor':solids.append(shape(space['polygon']))
    walkable=footprint.difference(unary_union(solids)).buffer(0)
    if walkable.is_empty:raise ValueError("Enable at least one indoor space with usable floor.")
    target=source.get('target_space_id')
    if target and target not in {s['id'] for s in spaces}|{g['id'] for g in graph['groups']}:
        raise ValueError("Placement target references a missing space or group.")
    if target:graph['target_space_id']=target
    selected={target}
    for group in graph['groups']:
        if group['id']==target:selected=set(group['members'])
    targets=[shape(s['polygon']) for s in spaces if s['active'] and s['use']=='event' and (not target or s['id'] in selected)]
    placement=walkable.intersection(unary_union(targets)) if targets else Polygon()
    adjacency=[]
    for opening in openings:
        if opening['kind']!='window' and opening['usable']:
            adjacency.append({'opening_id':opening['id'],'spaces':opening['space_ids'],'external':opening['external']})
    physical_parts=list(wall_solids)+[Polygon(f['points']) for f in graph['features'] if not f['walkable']]
    physical_tree=STRtree(physical_parts)
    for space in spaces:
        face=space_shapes[space['id']]
        local=[physical_parts[int(i)] for i in physical_tree.query(face)]
        space['area']=round(face.difference(unary_union(local)).area,3) if local else round(face.area,3)
        space['active_area']=space['area'] if space['active'] and space['use']!='outdoor' else 0
    architecture={'walls':render_walls,'openings':openings,'spaces':spaces,'features':graph['features'],'groups':graph['groups'],'floor_color':graph['floor_color'],
                  'dimensions':graph['dimensions'],'adjacency':adjacency,'notes':notes}
    # points is a compatibility outline only. All spatial consumers use the
    # compiled walkable/placement meshes, which retain disconnected regions.
    outline=footprint if footprint.geom_type=='Polygon' else footprint.convex_hull
    boundary={'kind':'polygon','points':[list(p) for p in outline.exterior.coords[:-1]],'footprint':mesh(footprint),
              'walkable':mesh(walkable),'placement':mesh(placement),'architecture':architecture}
    boundary['revision']=hashlib.sha256(json.dumps({'width':width,'height':height,'graph':{k:v for k,v in graph.items() if k!='reference'}},sort_keys=True,separators=(',',':')).encode()).hexdigest()
    doors=[o for o in openings if o['external'] and o['kind']!='window' and o['usable']
           and any(s['active'] and s['use']!='outdoor' and s['id'] in o['space_ids'] for s in spaces)]
    return {'format':3,'width':width,'height':height,'floorplan':graph,'boundary':boundary,'doors':doors,'windows':[],
            'columns':[],'partitions':[],'spaces':spaces}



def adapt_legacy(geometry):
    """Preserve clear perimeter dimensions, opening spans and legacy structures."""
    if geometry.get('floorplan'):return copy.deepcopy(geometry['floorplan'])
    from app.venue_geometry import enrich_opening
    w,h=geometry['width'],geometry['height'];boundary=geometry.get('boundary') or {}
    points=boundary.get('points') if boundary.get('kind')=='polygon' else [[0,0],[w,0],[w,h],[0,h]]
    graph={'nodes':[],'walls':[],'openings':[],'spaces':[],'features':[],'groups':[],'dimensions':[]}
    def node(p):
        found=next((n for n in graph['nodes'] if math.dist((n['x'],n['y']),p)<1e-6),None)
        if found:return found['id']
        key=f"node-{len(graph['nodes'])}";graph['nodes'].append({'id':key,'x':p[0],'y':p[1]});return key
    for i,a in enumerate(points):
        graph['walls'].append({'id':f"perimeter-{i}",'start':node(a),'end':node(points[(i+1)%len(points)]),'thickness':.2,'alignment':'outside','kind':'fixed','state':'deployed'})
    for kind in ('doors','windows'):
        for i,opening in enumerate(geometry.get(kind) or []):
            enriched=enrich_opening(opening,w,h,boundary);segment=enriched['segment'];center=Point((segment[0]+segment[2])/2,(segment[1]+segment[3])/2)
            candidates=[LineString([p,points[(j+1)%len(points)]]) for j,p in enumerate(points)]
            edge=min(range(len(points)),key=lambda j:candidates[j].distance(center))
            # Preserve the physical hinge when the perimeter traverses a
            # bottom/left wall in the opposite direction to legacy coordinates.
            hinge=opening.get('hinge','left')
            end_hinge=hinge in ('right','bottom')
            vx,vy=segment[2]-segment[0],segment[3]-segment[1]
            a,b=points[edge],points[(edge+1)%len(points)]
            reversed_direction=vx*(b[0]-a[0])+vy*(b[1]-a[1])<0
            hinge='right' if end_hinge!=reversed_direction else 'left'
            graph['openings'].append({'id':opening.get('id',f'{kind}-{i}'),'wall_id':f'perimeter-{edge}',
                'kind':'door' if kind=='doors' else 'window','position':candidates[edge].project(center),'width':opening['width'],'height':opening.get('height',2 if kind=='doors' else 1.2),
                'type':opening.get('type','standard'),'hinge':hinge,'swing':opening.get('swing','inward'),'style':opening.get('style','single'),'usable':True})
    for i,p in enumerate(geometry.get('partitions') or []):
        key=f'partition-{p.get("id",i)}'
        graph['walls'].append({'id':key,'start':node([p['x1'],p['y1']]),'end':node([p['x2'],p['y2']]),'thickness':p.get('thickness',.15),'kind':'fixed','state':'deployed'})
        for j,o in enumerate(p.get('openings',[])):
            graph['openings'].append({'id':f'{key}-gap-{j}','wall_id':key,'kind':'passage','position':o['position'],'width':o['width'],'type':'standard'})
    for i,c in enumerate(geometry.get('columns') or []):
        x,y,cw,ch=c['x'],c['y'],c['width'],c['height']
        poly=Point(x+cw/2,y+ch/2).buffer(cw/2,resolution=24) if c.get('shape')=='circle' else box(x,y,x+cw,y+ch)
        graph['features'].append({'id':f"column-{c.get('id',i)}",'name':'Structural column','kind':'column','points':[list(p) for p in poly.exterior.coords[:-1]],'walkable':False})
    return graph
