import { memo } from 'react';
import { Group, Line, Text, Path } from 'react-konva';
import { handleSharedStructureClick, handleSharedDblClick } from './structureClickTracker';

export function meshPath(mesh) {
  const polygons=mesh?.type==='Polygon'?[mesh.coordinates]:mesh?.type==='MultiPolygon'?mesh.coordinates:[];
  return polygons.flatMap(poly=>poly.map(ring=>`M ${ring.map(p=>p.join(' ')).join(' L ')} Z`)).join(' ');
}
function ArchitectureVenue({boundary,width,height,scale=25,labels=true,dimensions=true,onSelect,singleClickSelect=false,hiddenWallIds=[],spaceHandlers,inertLabels=false,preview=false}) {
  const architecture=boundary?.architecture;if(!architecture)return null;
  const dblSelect=(kind,id)=>(event)=>handleSharedDblClick(kind,id,onSelect,event);
  const handleStructureClick=(kind,id)=>(event)=>{
    if(singleClickSelect&&onSelect){if(event)event.cancelBubble=true;onSelect({kind,id,dblClick:event?.evt?.detail===2});return;}
    handleSharedStructureClick(kind,id,onSelect,event);
  };
  return <Group name="venue-architecture" scaleX={scale} scaleY={scale}>
    {architecture.spaces.map(space=><Path key={`space-${space.id}`} name={`room-${space.id}`} data={meshPath(space.polygon)} fill={architecture.floor_color||'#FFFFFF'} fillRule="evenodd"
      stroke="#D8DEE8" strokeWidth={.012} perfectDrawEnabled={false} listening={!!onSelect} {...spaceHandlers?.(space)}/>)}
    {architecture.walls.filter(wall=>!hiddenWallIds.includes(wall.id)).map(wall=>wall.retracted?<Line key={wall.id} name={`wall-${wall.id}`} points={[...wall.a,...wall.b]} dash={[.2,.15]} stroke="#7A879C" strokeWidth={.04} hitStrokeWidth={.4} perfectDrawEnabled={false} listening={!!onSelect} onClick={handleStructureClick('wall',wall.id)} onTap={handleStructureClick('wall',wall.id)} onDblClick={dblSelect('wall',wall.id)} onDblTap={dblSelect('wall',wall.id)}/>
      :<Group key={wall.id} name={`wall-${wall.id}`} listening={!!onSelect} onClick={handleStructureClick('wall',wall.id)} onTap={handleStructureClick('wall',wall.id)} onDblClick={dblSelect('wall',wall.id)} onDblTap={dblSelect('wall',wall.id)}>{wall.solids.map((poly,index)=><Path key={index} data={meshPath(poly)} fill="#263B4A" stroke="#263B4A" strokeWidth={.01} fillRule="evenodd" perfectDrawEnabled={false}/>)}</Group>)}
    {architecture.features.map(feature=><Line key={feature.id} points={feature.points.flat()} closed fill={feature.walkable?'#E8E6F2':'#4A5568'}
      stroke="#344454" strokeWidth={.025} dash={feature.kind==='ramp'?[.15,.1]:undefined} perfectDrawEnabled={false} listening={!!onSelect} onClick={handleStructureClick('feature',feature.id)} onTap={handleStructureClick('feature',feature.id)} onDblClick={dblSelect('feature',feature.id)} onDblTap={dblSelect('feature',feature.id)}/>)}
    {architecture.openings.filter(o=>!o.id.endsWith('-retracted')&&!hiddenWallIds.includes(o.wall_id)).map(opening=>{
      const [ax,ay,bx,by]=opening.segment;const length=Math.hypot(bx-ax,by-ay);if(!length)return null;
      const ux=(bx-ax)/length,uy=(by-ay)/length,nx=opening.normal[0],ny=opening.normal[1];
      if(opening.kind==='window')return <Line key={opening.id} name={`opening-${opening.id}`} points={[ax,ay,bx,by]} stroke="#3C8FBD" strokeWidth={.045} hitStrokeWidth={.4} perfectDrawEnabled={false} listening={!!onSelect} onClick={handleStructureClick('opening',opening.id)} onTap={handleStructureClick('opening',opening.id)} onDblClick={dblSelect('opening',opening.id)} onDblTap={dblSelect('opening',opening.id)}/>;
      if(opening.kind==='passage')return <Line key={opening.id} name={`opening-${opening.id}`} points={[ax,ay,bx,by]} stroke="#9AA8B9" dash={[.1,.1]} strokeWidth={.02} hitStrokeWidth={.4} perfectDrawEnabled={false} listening={!!onSelect} onClick={handleStructureClick('opening',opening.id)} onTap={handleStructureClick('opening',opening.id)} onDblClick={dblSelect('opening',opening.id)} onDblTap={dblSelect('opening',opening.id)}/>;
      const color=opening.usable===false?'#BD8033':opening.external?(opening.type==='exit'?'#CA4D4D':opening.type==='entrance'?'#218760':'#66778C'):'#74849A';
      if(opening.style==='sliding')return <Group key={opening.id} name={`opening-${opening.id}`} listening={!!onSelect} onClick={handleStructureClick('opening',opening.id)} onTap={handleStructureClick('opening',opening.id)} onDblClick={dblSelect('opening',opening.id)} onDblTap={dblSelect('opening',opening.id)}><Line points={[ax,ay,bx,by]} stroke={color} strokeWidth={.025} hitStrokeWidth={.4} perfectDrawEnabled={false}/><Line points={[ax+nx*.08,ay+ny*.08,bx+nx*.08,by+ny*.08]} stroke={color} strokeWidth={.025} hitStrokeWidth={.4} perfectDrawEnabled={false}/></Group>;
      const double=opening.style==='double',radius=length/(double?2:1),direction=opening.swing==='outward'?-1:1;
      const leaves=double?[[ax,ay,1],[bx,by,-1]]:opening.hinge==='right'?[[bx,by,-1]]:[[ax,ay,1]];
      return <Group key={opening.id} name={`opening-${opening.id}`} listening={!!onSelect} onClick={handleStructureClick('opening',opening.id)} onTap={handleStructureClick('opening',opening.id)} onDblClick={dblSelect('opening',opening.id)} onDblTap={dblSelect('opening',opening.id)}>
        <Line points={[ax,ay,bx,by]} stroke={color} strokeWidth={.045} hitStrokeWidth={.4} perfectDrawEnabled={false}/>
        {leaves.map(([x,y,side],index)=>{
          const arc=Array.from({length:17},(_,i)=>{const a=i*Math.PI/32;return [x+ux*side*radius*Math.cos(a)+nx*direction*radius*Math.sin(a),y+uy*side*radius*Math.cos(a)+ny*direction*radius*Math.sin(a)];}).flat();
          return <Group key={index}>
            <Line points={[x,y,...arc]} closed fill="rgba(0,0,0,0.001)" hitStrokeWidth={.2} perfectDrawEnabled={false}/>
            <Line points={[x,y,x+nx*direction*radius,y+ny*direction*radius]} stroke={color} strokeWidth={.02} hitStrokeWidth={.3} perfectDrawEnabled={false}/>
            <Line points={arc} stroke={color} strokeWidth={.012} hitStrokeWidth={.2} perfectDrawEnabled={false}/>
          </Group>;
        })}
      </Group>;
    })}
    {labels&&architecture.spaces.map(space=>{
      const [x,y]=space.label_point;return <Group key={`label-${space.id}`} name={`room-label-${space.id}`} x={x} y={y} listening={!!onSelect&&!inertLabels} {...spaceHandlers?.(space)}>
        <Text x={-3} y={-.28} width={6} align="center" text={space.name} fontSize={Math.max(.18,12/scale)} fontStyle="bold" fill="#334859"/>
        <Text x={-3} y={.12} width={6} align="center" text={`${preview?'≈ ':''}${space.area.toFixed(2)} m²${space.active&&space.use!=='outdoor'?'':' · excluded'}`} fontSize={Math.max(.13,10/scale)} fill="#6E7C8C"/>
      </Group>;
    })}
    {dimensions&&<Group listening={false}>
      <Line points={[0,height+1.2,width,height+1.2]} stroke="#7D8797" strokeWidth={.02} perfectDrawEnabled={false}/>
      <Line points={[0,height,0,height+1.4]} stroke="#7D8797" strokeWidth={.02} perfectDrawEnabled={false}/><Line points={[width,height,width,height+1.4]} stroke="#7D8797" strokeWidth={.02} perfectDrawEnabled={false}/>
      <Text x={width/2-1.5} y={height+1.25} width={3} align="center" text={`${width.toFixed(2)} m`} fontSize={10/scale} fill="#536276"/>
      <Line points={[-1.2,0,-1.2,height]} stroke="#7D8797" strokeWidth={.02} perfectDrawEnabled={false}/>
      <Text x={-1.7} y={height/2+1} width={2} rotation={-90} align="center" text={`${height.toFixed(2)} m`} fontSize={10/scale} fill="#536276"/>
      {architecture.dimensions.map((d,i)=><Group key={i}><Line points={[...d.start,...d.end]} stroke="#8693A5" strokeWidth={.015} perfectDrawEnabled={false}/><Text x={(d.start[0]+d.end[0])/2-2} y={(d.start[1]+d.end[1])/2-.35} width={4} align="center" text={d.text} fontSize={10/scale} fill="#637285"/></Group>)}
    </Group>}
  </Group>;
}
export default memo(ArchitectureVenue);
