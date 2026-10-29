import { wallEnds } from './floorplanTools.js';

const EPS=1e-7,rad=Math.PI/180;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const point=n=>[n.x,n.y];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const normalize=angle=>(angle%360+360)%360;
const difference=(a,b)=>Math.abs((a-b+540)%360-180);
const nearest=(points,p)=>points.sort((a,b)=>distance(a,p)-distance(b,p))[0];
function projection(p,line){const[a,b]=line,u=subtract(b,a),t=dot(subtract(p,a),u)/dot(u,u);return[a[0]+u[0]*t,a[1]+u[1]*t];}
function intersection(first,second){
  const[a,b]=first,[c,d]=second,u=subtract(b,a),v=subtract(d,c),cross=u[0]*v[1]-u[1]*v[0];
  if(Math.abs(cross)<EPS)return null;
  const t=((c[0]-a[0])*v[1]-(c[1]-a[1])*v[0])/cross;return[a[0]+u[0]*t,a[1]+u[1]*t];
}
function lineCircle(line,circle){
  const foot=projection(circle.center,line),gap=distance(foot,circle.center),r=circle.radius;
  if(gap>r+EPS)return[];
  const[a,b]=line,len=distance(a,b),offset=Math.sqrt(Math.max(0,r*r-gap*gap));
  return[-1,1].map(sign=>[foot[0]+sign*(b[0]-a[0])/len*offset,foot[1]+sign*(b[1]-a[1])/len*offset]);
}
function circleCircle(a,b){
  const d=distance(a.center,b.center);if(d<EPS||d>a.radius+b.radius+EPS||d<Math.abs(a.radius-b.radius)-EPS)return[];
  const along=(a.radius*a.radius-b.radius*b.radius+d*d)/(2*d),height=Math.sqrt(Math.max(0,a.radius*a.radius-along*along));
  const u=subtract(b.center,a.center).map(n=>n/d),base=[a.center[0]+u[0]*along,a.center[1]+u[1]*along];
  return[-1,1].map(sign=>[base[0]-u[1]*height*sign,base[1]+u[0]*height*sign]);
}
function projectCircle(p,circle){const v=subtract(p,circle.center),l=Math.hypot(...v);return l<EPS?[circle.center[0]+circle.radius,circle.center[1]]:[circle.center[0]+v[0]/l*circle.radius,circle.center[1]+v[1]/l*circle.radius];}
function angleAt(p,a,b){const u=subtract(a,p),v=subtract(b,p);return Math.acos(Math.max(-1,Math.min(1,dot(u,v)/(Math.hypot(...u)*Math.hypot(...v)))))/rad;}

export function constrainCorner(graph,id,candidate){
  const node=graph.nodes.find(n=>n.id===id),incident=graph.walls.filter(w=>w.start===id||w.end===id),circles=[],lines=[];
  for(const w of incident){
    const[a,b]=wallEnds(graph,w),anchor=point(a.id===id?b:a);
    if(w.length_locked)circles.push({center:anchor,radius:w.locked_length??distance(point(a),point(b))});
    if(w.position_locked)lines.push(w.locked_line||[point(a),point(b)]);
  }
  if(!circles.length&&!lines.length)return candidate;
  const candidates=[point(node)];
  if(circles.length){
    for(const c of circles){candidates.push(projectCircle(candidate,c));for(const line of lines)candidates.push(...lineCircle(line,c));}
    for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++)candidates.push(...circleCircle(circles[i],circles[j]));
  }else{
    for(const line of lines)candidates.push(projection(candidate,line));
    for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){const p=intersection(lines[i],lines[j]);if(p)candidates.push(p);}
  }
  const valid=candidates.filter(p=>p.every(Number.isFinite)&&circles.every(c=>Math.abs(distance(p,c.center)-c.radius)<.0002)&&lines.every(line=>distance(p,projection(p,line))<.0002));
  if(!valid.length)throw Error('Unlock an adjoining wall to move this corner.');
  return nearest(valid,candidate);
}

export function assertWallLocks(graph){
  for(const wall of graph.walls){
    const[a,b]=wallEnds(graph,wall),ends=[point(a),point(b)];
    if(wall.length_locked&&Math.abs(distance(...ends)-(wall.locked_length??distance(...ends)))>.0003)throw Error('Unlock the adjoining wall length before changing it.');
    if(wall.position_locked&&wall.locked_line&&ends.some(p=>distance(p,projection(p,wall.locked_line))>.0003))throw Error('Unlock the wall position before moving or tilting it.');
  }
}

// Coordinate magnets have priority. Angular magnets acquire at 3 degrees and
// release at 5, so one target remains stable while the pointer hovers near it.
export function snapCornerNode(graph,id,raw,{tolerance=.15,free=false,increment=45,state={}}={}){
  const axes={},guides=[],others=graph.nodes.filter(n=>n.id!==id);
  let p=[...raw],chosen=null;
  if(!free){
    for(const[index,key]of [[0,'x'],[1,'y']]){
      const previous=state.axes?.[key];
      const next=previous!==undefined&&Math.abs(raw[index]-previous)<=tolerance*1.5?previous
        :others.map(n=>n[key]).filter(v=>Math.abs(raw[index]-v)<=tolerance).sort((a,b)=>Math.abs(a-raw[index])-Math.abs(b-raw[index]))[0];
      if(next!==undefined){axes[key]=next;p[index]=next;}
    }
    if(Object.keys(axes).length<2){
      const candidates=[],incident=graph.walls.filter(w=>w.start===id||w.end===id),anchors=incident.map(w=>graph.nodes.find(n=>n.id===(w.start===id?w.end:w.start)));
      const axis=axes.x!==undefined?[[axes.x,0],[axes.x,1]]:axes.y!==undefined?[[0,axes.y],[1,axes.y]]:null;
      const offer=c=>{
        if(c.error>(state.angle===c.id?5:3))return;
        let locations=[c.point];
        if(axis){
          if(c.circle)locations=lineCircle(axis,c.circle);
          else{
            const hit=intersection(axis,c.line);
            // A ray on the captured coordinate line adds no constraint. Do not
            // let its hysteresis prevent a real corner-angle magnet acquiring.
            if(!hit&&c.id.startsWith('ray-'))return;
            locations=hit?[hit]:distance(p,projection(p,c.line))<EPS?[p]:[];
          }
        }
        locations=locations.filter(q=>q.every(Number.isFinite)&&c.verify(q));
        if(locations.length)candidates.push({...c,point:nearest(locations,p)});
      };
      for(const anchor of anchors){
        const a=point(anchor),delta=subtract(raw,a),length=Math.hypot(...delta);if(length<.05)continue;
        const rawAngle=normalize(Math.atan2(delta[1],delta[0])/rad),bases=[0];
        for(const wall of graph.walls.filter(w=>(w.start===anchor.id||w.end===anchor.id)&&w.start!==id&&w.end!==id)){
          const other=graph.nodes.find(n=>n.id===(wall.start===anchor.id?wall.end:wall.start));bases.push(Math.atan2(other.y-anchor.y,other.x-anchor.x)/rad);
        }
        const rays=new Set();for(const base of bases)for(let step=0;step<360/increment;step++)rays.add(Math.round(normalize(base+step*increment)*1e6)/1e6);
        for(const angle of rays){const u=[Math.cos(angle*rad),Math.sin(angle*rad)],line=[a,[a[0]+u[0],a[1]+u[1]]];
          offer({id:`ray-${anchor.id}-${angle}`,point:[a[0]+length*u[0],a[1]+length*u[1]],line,error:difference(rawAngle,angle),label:`${Number(angle.toFixed(1))}°`,guide:q=>[a,q],verify:q=>dot(subtract(q,a),u)>.05&&distance(q,projection(q,line))<.0002});
        }
      }
      if(anchors.length===2){
        const a=point(anchors[0]),b=point(anchors[1]),d=distance(a,b),middle=[(a[0]+b[0])/2,(a[1]+b[1])/2],angle=angleAt(raw,a,b);
        if(d>.1){
          const line=[a,b],on=projection(raw,line),t=dot(subtract(on,a),subtract(b,a))/(d*d);
          if(t>0&&t<1)offer({id:'straight',point:on,line,error:Math.abs(180-angle),label:'180°',guide:q=>[a,q,b],verify:q=>distance(q,a)>.05&&distance(q,b)>.05&&Math.abs(angleAt(q,a,b)-180)<.001});
          for(const target of [45,90,135])for(const sign of [-1,1]){
            const offset=d/(2*Math.tan(target*rad))*sign,circle={center:[middle[0]-(b[1]-a[1])/d*offset,middle[1]+(b[0]-a[0])/d*offset],radius:d/(2*Math.sin(target*rad))};
            offer({id:`interior-${target}-${sign}`,point:projectCircle(raw,circle),circle,error:Math.abs(angle-target),label:`${target}°`,guide:q=>[a,q,b],verify:q=>distance(q,a)>.05&&distance(q,b)>.05&&Math.abs(angleAt(q,a,b)-target)<.05});
          }
        }
      }
      const corners=candidates.filter(c=>!c.id.startsWith('ray-')),pool=corners.length?corners:candidates;
      chosen=pool.find(c=>c.id===state.angle)||pool.sort((a,b)=>distance(a.point,p)-distance(b.point,p))[0];
      if(chosen)p=chosen.point;
    }
  }
  p=constrainCorner(graph,id,p).map(n=>Math.round(n*10000)/10000);
  for(const[index,key]of [[0,'x'],[1,'y']])if(axes[key]!==undefined&&Math.abs(p[index]-axes[key])<.0002)guides.push({axis:key,value:axes[key]});else delete axes[key];
  if(chosen&&!chosen.verify(p))chosen=null;
  if(chosen)guides.push({axis:'angle',points:chosen.guide(p)});
  return {changes:{[id]:{x:p[0],y:p[1]}},guides,label:chosen?.label||(guides.length?'Aligned':null),state:{axes,angle:chosen?.id}};
}
