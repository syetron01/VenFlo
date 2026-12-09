import { G, Path, Line, Text } from 'react-native-svg';

export interface FloorMesh { type: string; coordinates: number[][][] | number[][][][] }
export interface VenueBoundary {
  kind?: string; points?: number[][]; walkable?: FloorMesh;
  architecture?: {
    spaces: { id:string; name:string; use:string; active:boolean; area:number; label_point:number[]; polygon:FloorMesh }[];
    walls: { id:string; a:number[]; b:number[]; retracted:boolean; solids:FloorMesh[] }[];
    features: { id:string; points:number[][]; walkable:boolean; kind:string }[];
    openings: { id:string; segment:number[]; normal:number[]; width:number; kind:string; type:string; style:string; hinge:string; swing:string; external:boolean; usable:boolean }[];
    dimensions: { start:number[]; end:number[]; text:string }[];
  };
}
export function meshPath(mesh?:FloorMesh):string {
  const polygons=mesh?.type==='Polygon'?[mesh.coordinates as number[][][]]:mesh?.type==='MultiPolygon'?mesh.coordinates as number[][][][]:[];
  return polygons.flatMap(poly=>poly.map(ring=>`M ${ring.map(p=>p.join(' ')).join(' L ')} Z`)).join(' ');
}
export default function ArchitectureVenue({boundary,scale,background=false,dimensions=false}:{boundary?:VenueBoundary|null;scale:number;background?:boolean;dimensions?:boolean}) {
  const a=boundary?.architecture;if(!a)return null;
  const fills:Record<string,string>={event:'#F8FAFD',corridor:'#F0F4F8',foyer:'#F1F6FA',support:'#EEEEF0',outdoor:'#F4F4F1'};
  return <G scale={scale}>
    {background?a.spaces.map(s=><Path key={s.id} d={meshPath(s.polygon)} fill={fills[s.use]||fills.event} fillRule="evenodd"/>):<>
      {a.walls.map(w=>w.retracted?<Line key={w.id} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke="#7A879C" strokeWidth={.04} strokeDasharray=".2 .15"/>:<G key={w.id}>{w.solids.map((p,i)=><Path key={i} d={meshPath(p)} fill="#263B4A" fillRule="evenodd"/>)}</G>)}
      {a.features.map(f=><Path key={f.id} d={`M ${f.points.map(p=>p.join(' ')).join(' L ')} Z`} fill={f.walkable?'#E8E6F2':'#4A5568'} stroke="#344454" strokeWidth={.025}/>)}
      {a.openings.filter(o=>!o.id.endsWith('-retracted')).map(o=>{
        const[ax,ay,bx,by]=o.segment,l=Math.hypot(bx-ax,by-ay),ux=(bx-ax)/l,uy=(by-ay)/l,[nx,ny]=o.normal;
        const color=o.kind==='window'?'#3C8FBD':!o.usable?'#BD8033':o.external?(o.type==='exit'?'#CA4D4D':o.type==='entrance'?'#218760':'#74849A'):'#74849A';
        const double=o.style==='double',r=l/(double?2:1),direction=o.swing==='outward'?-1:1,leaves=double?[[ax,ay,1],[bx,by,-1]]:o.hinge==='right'?[[bx,by,-1]]:[[ax,ay,1]];
        return <G key={o.id}><Line x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth={.035}/>{o.kind==='door'&&(o.style==='sliding'?<Line x1={ax+nx*.08} y1={ay+ny*.08} x2={bx+nx*.08} y2={by+ny*.08} stroke={color} strokeWidth={.025}/>:leaves.map(([x,y,side],i)=>{
          const arc=Array.from({length:17},(_,j)=>{const angle=j*Math.PI/32;return[x+ux*side*r*Math.cos(angle)+nx*direction*r*Math.sin(angle),y+uy*side*r*Math.cos(angle)+ny*direction*r*Math.sin(angle)];});
          return <G key={i}><Line x1={x} y1={y} x2={x+nx*direction*r} y2={y+ny*direction*r} stroke={color} strokeWidth={.02}/><Path d={`M ${arc.map(p=>p.join(' ')).join(' L ')}`} fill="none" stroke={color} strokeWidth={.012}/></G>;
        }))}</G>;
      })}
      {a.spaces.map(s=><G key={s.id}><Text x={s.label_point[0]} y={s.label_point[1]-.1} fontSize={Math.max(.18,10/scale)} fontWeight="bold" fill="#334859" textAnchor="middle">{s.name}</Text><Text x={s.label_point[0]} y={s.label_point[1]+.3} fontSize={Math.max(.13,8/scale)} fill="#6E7C8C" textAnchor="middle">{s.area.toFixed(1)} m²{!s.active||s.use==='outdoor'?' · excluded':''}</Text></G>)}
      {dimensions && a.dimensions?.length ? a.dimensions.map((d,i)=>(
        <G key={`dim-${i}`}>
          <Line x1={d.start[0]} y1={d.start[1]} x2={d.end[0]} y2={d.end[1]} stroke="#8693A5" strokeWidth={0.015} />
          <Text x={(d.start[0]+d.end[0])/2} y={(d.start[1]+d.end[1])/2-0.15} fontSize={Math.max(0.16,10/scale)} fill="#637285" textAnchor="middle">{d.text}</Text>
        </G>
      )) : null}
    </>}
  </G>;
}
