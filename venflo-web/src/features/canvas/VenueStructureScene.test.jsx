import { configure,act, fireEvent, render, screen, waitFor } from '@testing-library/react';
configure({asyncUtilTimeout:3000});
import { useRef } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import useVenueStructure from './useVenueStructure';
import VenueStructureScene from './VenueStructureScene';
import { canvasApi } from '../../api/endpoints';
import { addRoomPreset } from './floorplanTools';
import { roomFaces, previewBoundary } from './floorplanInteraction';

vi.mock('../../api/endpoints',()=>({canvasApi:{previewStructure:vi.fn()}}));
vi.mock('../planner/captureUi',()=>({useMediaUrl:()=>null}));
vi.mock('react-konva',async()=>{
  const {useRef}=await import('react');
  const Shape=({children,name,text,onClick,onDblClick,onMouseDown,onDragStart,onDragMove,onDragEnd,x=0,y=0})=>{
    const position=useRef({x,y}),pointer=useRef({x:0,y:0}),started=useRef(false);
    const node={position:value=>value?(position.current=value):position.current,stopDrag:vi.fn(),getStage:()=>({getRelativePointerPosition:()=>pointer.current})};
    const event=evt=>{pointer.current={x:evt.clientX,y:evt.clientY};return {evt,target:node,currentTarget:node,cancelBubble:false};};
    return <div data-testid={name} onClick={evt=>{evt.stopPropagation();onClick?.(event(evt));}}
      onDoubleClick={evt=>{evt.stopPropagation();onDblClick?.(event(evt));}}
      onMouseDown={evt=>{evt.stopPropagation();started.current=false;onMouseDown?.(event(evt));}}
      onMouseMove={evt=>{evt.stopPropagation();if(!started.current){started.current=true;onDragStart?.(event(evt));}onDragMove?.(event(evt));}}
      onMouseUp={evt=>{evt.stopPropagation();if(started.current)onDragEnd?.(event(evt));started.current=false;}}>{text}{children}</div>;
  };
  return {Group:Shape,Path:Shape,Line:Shape,Circle:Shape,Text:Shape,Image:Shape,Rect:Shape};
});

const plan=addRoomPreset({nodes:[],walls:[],spaces:[],openings:[],features:[],groups:[],dimensions:[]},'square',[2,2],8,6);
plan.openings=[{id:'door',wall_id:plan.walls[0].id,position:3,width:1.5,kind:'door',style:'double',hinge:'left',swing:'inward',usable:true}];
const compile=draft=>({...draft,boundary:{...previewBoundary(draft.floorplan,roomFaces(draft.floorplan)),revision:JSON.stringify(draft.floorplan)}});
const geometry=compile({width:20,height:16,floorplan:plan});
it('renders the read-only review scene without editor drawing points',()=>{
  render(<VenueStructureScene graph={plan} compiled={geometry} draft={geometry}
    tool="select" editable={false} handActive labels dimensions zoom={100}/>);
  expect(screen.getAllByText('8.00 m').length).toBeGreaterThan(0);
});
function Harness({onSave,source=geometry}){
  const stage=useRef(null),view=useRef({zoom:100,x:0,y:0});
  const venue=useVenueStructure({projectId:1,geometry:source,active:true,stageRef:stage,viewRef:view,handActive:false,onSave});
  return <><button onClick={venue.undo} disabled={!venue.canUndo}>Undo gesture</button>{venue.scene}{venue.panel}</>;
}
const point=([x,y])=>({clientX:x*25,clientY:y*25});
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubGlobal('requestAnimationFrame',cb=>setTimeout(cb,0));vi.stubGlobal('cancelAnimationFrame',clearTimeout);
  canvasApi.previewStructure.mockImplementation(async(id,draft)=>compile(draft));
});
async function setup(source=geometry){const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave} source={source}/>);await waitFor(()=>expect(canvasApi.previewStructure).toHaveBeenCalledOnce());canvasApi.previewStructure.mockClear();return onSave;}
async function drag(target,from,to){fireEvent.mouseDown(target,point(from));fireEvent.mouseMove(target,point(to));await act(async()=>new Promise(resolve=>setTimeout(resolve,2)));fireEvent.mouseUp(target,point(to));}

it('does not allow moving the floor plan until it is triple clicked',async()=>{
  const onSave=await setup(),room=screen.getByTestId(`room-${plan.spaces[0].id}`);
  fireEvent.click(room,{detail:1});
  fireEvent.mouseDown(room,point([5,5]));fireEvent.mouseMove(room,point([8,7]));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,2)));
  fireEvent.mouseUp(room,point([8,7]));
  expect(canvasApi.previewStructure).not.toHaveBeenCalled();expect(onSave).not.toHaveBeenCalled();

  fireEvent.click(room,{detail:3});
  fireEvent.mouseDown(room,point([5,5]));fireEvent.mouseMove(room,point([8,7]));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,2)));
  fireEvent.mouseUp(room,point([8,7]));
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
});

it('previews room movement without API calls, validates once on release, and undoes the whole gesture',async()=>{
  const onSave=await setup(),room=screen.getByTestId(`room-${plan.spaces[0].id}`);
  fireEvent.click(room,{detail:3});
  fireEvent.mouseDown(room,point([5,5]));fireEvent.mouseMove(room,point([8,7]));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,2)));
  expect(canvasApi.previewStructure).not.toHaveBeenCalled();expect(onSave).not.toHaveBeenCalled();
  fireEvent.mouseUp(room,point([8,7]));await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  expect(canvasApi.previewStructure).toHaveBeenCalledOnce();
  expect(onSave.mock.calls[0][0].floorplan.nodes[0]).toMatchObject({x:5,y:4});
  fireEvent.click(screen.getByText('Undo gesture'));await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(2));
  expect(onSave.mock.calls[1][0].floorplan.nodes).toEqual(plan.nodes);expect(screen.getByText('Undo gesture')).toBeDisabled();
});
it('cancels an in-progress room drag without saving or adding history',async()=>{
  const onSave=await setup(),room=screen.getByTestId(`room-${plan.spaces[0].id}`);
  fireEvent.click(room,{detail:3});
  fireEvent.mouseDown(room,point([5,5]));fireEvent.mouseMove(room,point([8,7]));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,2)));
  fireEvent.keyDown(window,{key:'Escape'});fireEvent.mouseUp(room,point([8,7]));
  expect(canvasApi.previewStructure).not.toHaveBeenCalled();expect(onSave).not.toHaveBeenCalled();expect(screen.getByText('Undo gesture')).toBeDisabled();
});
it('retains the last valid room when the server rejects a released gesture',async()=>{
  const onSave=await setup();canvasApi.previewStructure.mockRejectedValue(new Error('Review the overlapping room labels.'));
  const room=screen.getByTestId(`room-${plan.spaces[0].id}`);
  fireEvent.click(room,{detail:3});
  await drag(room,[5,5],[8,7]);
  expect(await screen.findByText('Review the overlapping room labels.')).toBeVisible();
  expect(onSave).not.toHaveBeenCalled();expect(screen.getByText('Undo gesture')).toBeDisabled();
});
it('preserves a released drag when leaving during server validation',async()=>{
  const onSave=vi.fn().mockResolvedValue({}),view=render(<Harness onSave={onSave}/>);
  await waitFor(()=>expect(canvasApi.previewStructure).toHaveBeenCalledOnce());
  let finish;
  canvasApi.previewStructure.mockImplementationOnce((id,draft)=>new Promise(resolve=>{finish=()=>resolve(compile(draft));}));
  const room=screen.getByTestId(`room-${plan.spaces[0].id}`);
  fireEvent.click(room,{detail:3});
  await drag(room,[5,5],[8,7]);view.unmount();
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].floorplan.nodes[0]).toMatchObject({x:5,y:4});
  await act(async()=>finish());expect(onSave).toHaveBeenCalledOnce();
});
it('resizes an opening with an endpoint handle and saves the wall aperture width',async()=>{
  const onSave=await setup();
  // Opening line is selected through the actual ArchitectureVenue callback (triple-click on room).
  fireEvent.click(screen.getByTestId(`room-${plan.spaces[0].id}`),{detail:3});
  // Select via the controller's drawing-tools room selection first, then use
  // the opening's hit target (double-click on opening).
  fireEvent.click(screen.getByTestId('opening-hit-door'),{detail:2});
  await drag(screen.getByTestId('opening-door-1'),[5.75,2],[6.25,2]);
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  const door=onSave.mock.calls[0][0].floorplan.openings[0];
  expect(door.width).toBe(2);expect(door.position-door.width/2).toBe(2.25);
});

it('selects an opening directly via double-click on ArchitectureVenue and slides its placement with the center handle',async()=>{
  const onSave=await setup();
  // Double clicking the opening in ArchitectureVenue directly selects the door
  fireEvent.click(screen.getByTestId('opening-door'),{detail:2});
  expect(screen.getByTestId('opening-door-move')).toBeInTheDocument();
  await drag(screen.getByTestId('opening-door-move'),[5,2],[6.5,2]);
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  const door=onSave.mock.calls[0][0].floorplan.openings[0];
  expect(door.position).toBe(4.5);
  expect(door.width).toBe(1.5);
});

it('rejects a position-locked wall drag without an uncaught error, history entry or server call',async()=>{
  const locked=structuredClone(plan),wall=locked.walls[1];
  wall.position_locked=true;wall.locked_line=[[10,2],[10,8]];
  const onSave=await setup(compile({width:20,height:16,floorplan:locked}));
  fireEvent.click(screen.getByTestId(`room-${plan.spaces[0].id}`),{detail:3});
  await drag(screen.getByTestId(`edge-${wall.id}`),[10,5],[12,5]);
  expect(screen.getByRole('status')).toHaveTextContent(/Unlock this wall/);
  expect(canvasApi.previewStructure).not.toHaveBeenCalled();expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Undo gesture')).toBeDisabled();
});
