import { beforeEach,expect,it,vi } from 'vitest';
import { act,configure,fireEvent,render,screen,waitFor } from '@testing-library/react';
configure({asyncUtilTimeout:3000});
import { useRef,useState } from 'react';
import useVenueStructure from './useVenueStructure';
import { canvasApi } from '../../api/endpoints';
vi.mock('../../api/endpoints',()=>({canvasApi:{previewStructure:vi.fn()}}));
vi.mock('../planner/captureUi',()=>({useMediaUrl:()=>null}));
vi.mock('./VenueStructureScene',()=>({default:({onSelect,editable,graph})=><div data-testid="structure" data-editable={editable} data-graph={JSON.stringify(graph)}><button onClick={()=>onSelect({kind:'space',id:'hall'})}>Select Hall A</button><button onClick={()=>onSelect({kind:'wall',id:'wall'})}>Select wall</button></div>}));
const geometry={width:20,height:15,doors:[],floorplan:{nodes:[{id:'a',x:0,y:0},{id:'b',x:20,y:0}],walls:[{id:'wall',start:'a',end:'b',thickness:.2}],openings:[{id:'door1',wall_id:'wall',position:5,width:1.8,kind:'door',type:'entrance',style:'double',hinge:'left',swing:'inward',usable:true}],features:[{id:'feat1',kind:'column',name:'North Pillar',points:[[4,4],[4.6,4],[4.6,4.6],[4,4.6]],height:3,walkable:false}],spaces:[{id:'hall',name:'Hall A',seed:[5,5],use:'event',active:true}],groups:[],dimensions:[]},boundary:{revision:'initial',architecture:{spaces:[{id:'hall',name:'Hall A',area:300,polygon:{type:'Polygon',coordinates:[[[0,0],[20,0],[20,15],[0,15],[0,0]]]}}],walls:[],features:[],openings:[],dimensions:[]}}};
function Harness({onSave,onReady,source=geometry,startActive=true,admin=false,previewRequest,pointerPos}){const[active,setActive]=useState(startActive),stage=useRef(pointerPos?{getPointerPosition:()=>pointerPos}:null),view=useRef({zoom:100,x:0,y:0});const venue=useVenueStructure({projectId:7,geometry:source,onSave,onReady,active,enabled:true,stageRef:stage,viewRef:view,handActive:false,previewRequest,autoSave:!admin,cacheEnabled:!admin,structuralOnly:admin});return <><button onClick={()=>setActive(v=>!v)}>Toggle Venue</button><button onClick={venue.undo} disabled={!venue.canUndo}>Undo</button><button onClick={venue.redo} disabled={!venue.canRedo}>Redo</button>{pointerPos&&<button onClick={()=>venue.click({evt:{button:0},target:stage.current})}>Click canvas</button>}{venue.scene}{active&&venue.overlays}{active&&venue.panel}</>;}
beforeEach(()=>{vi.clearAllMocks();canvasApi.previewStructure.mockImplementation(async(id,draft)=>({...geometry,...draft,boundary:{...geometry.boundary,revision:JSON.stringify(draft),architecture:{...geometry.boundary.architecture,spaces:geometry.boundary.architecture.spaces}}}));});
it('edits and automatically saves room metadata in the existing inspector, with undo and redo',async()=>{
  const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave}/>);
  fireEvent.click(screen.getByText('Select Hall A'));fireEvent.change(screen.getByLabelText('Original room name'),{target:{value:'宴会場 A'}});
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());expect(onSave.mock.calls[0][0].floorplan.spaces[0].name).toBe('宴会場 A');
  fireEvent.click(screen.getByText('Undo'));await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(2));expect(onSave.mock.calls[1][0].floorplan.spaces[0].name).toBe('Hall A');
  fireEvent.click(screen.getByText('Redo'));await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(3));expect(onSave.mock.calls[2][0].floorplan.spaces[0].name).toBe('宴会場 A');
  expect(screen.queryByText('Save structure')).toBeNull();
},15000);
it('lists detected blueprint elements in Structure elements and allows reclassifying features',async()=>{
  const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave}/>);
  fireEvent.click(screen.getByText(/entrance door #1/i));
  expect(screen.getByLabelText('Opening')).toHaveValue('door');
  fireEvent.click(screen.getByText('North Pillar'));
  expect(screen.getByLabelText('Type')).toHaveValue('column');
  fireEvent.change(screen.getByLabelText('Type'),{target:{value:'stage'}});
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].floorplan.features[0].kind).toBe('stage');
});
it('keeps admin template edits local until Save template and hides project-only tools',async()=>{
  const onSave=vi.fn(),previewRequest=vi.fn(async(_id,draft)=>({...geometry,...draft,boundary:geometry.boundary}));
  const rendered=render(<Harness onSave={onSave} admin previewRequest={previewRequest}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});
  await waitFor(()=>expect(previewRequest).toHaveBeenCalled());
  expect(screen.getByText('Changes not saved')).toBeVisible();
  expect(screen.queryByText('Stage')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Auto Arrange target')).not.toBeInTheDocument();
  rendered.unmount();
  expect(onSave).not.toHaveBeenCalled();
});
it('selects the invalid wall returned by admin structure preview',async()=>{
  const error=Object.assign(new Error('Wall wall has invalid geometry.'),{data:{error_node_id:'wall'}});
  const previewRequest=vi.fn().mockRejectedValue(error);
  render(<Harness admin previewRequest={previewRequest}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});
  expect(await screen.findByText('Wall wall has invalid geometry.')).toBeVisible();
  expect(screen.getByLabelText('Wall type')).toBeInTheDocument();
});
it('keeps invalid changes editable and does not persist invalid geometry',async()=>{
  const onSave=vi.fn();canvasApi.previewStructure.mockRejectedValue(new Error('Close the outer wall loop.'));render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});expect(await screen.findByText('Close the outer wall loop.')).toBeVisible();expect(onSave).not.toHaveBeenCalled();expect(screen.getByText('Wall')).toBeEnabled();
});
it('retains the current draft when closing and reopening Venue',async()=>{
  const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});fireEvent.click(screen.getByText('Toggle Venue'));await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());fireEvent.click(screen.getByText('Toggle Venue'));expect(screen.getByLabelText('Floor color')).toHaveValue('#d8e4f0');
});
it('reports a failed project save instead of claiming the draft was saved',async()=>{
  const onSave=vi.fn().mockRejectedValue('Network unavailable');render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});
  expect(await screen.findByText('Network unavailable')).toBeVisible();expect(screen.getByText('Retry saving valid changes')).toBeEnabled();
});
it('flushes the last edit when leaving during the preview debounce',async()=>{
  const onSave=vi.fn().mockResolvedValue({}),view=render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});view.unmount();
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());expect(onSave.mock.calls[0][0].floorplan.floor_color).toBe('#d8e4f0');
});

it('normalizes legacy geometry once in Asset mode and keeps the same graph when switching tabs',async()=>{
  const onReady=vi.fn(),onSave=vi.fn();canvasApi.previewStructure.mockResolvedValue(geometry);
  render(<Harness startActive={false} source={{width:20,height:15,doors:[]}} onReady={onReady} onSave={onSave}/>);
  await waitFor(()=>expect(onReady).toHaveBeenCalledOnce());
  const scene=screen.getByTestId('structure'),before=scene.dataset.graph;expect(scene).toHaveAttribute('data-editable','false');
  fireEvent.click(screen.getByText('Toggle Venue'));expect(scene).toHaveAttribute('data-editable','true');expect(scene.dataset.graph).toBe(before);
  fireEvent.click(screen.getByText('Toggle Venue'));expect(scene.dataset.graph).toBe(before);
  expect(canvasApi.previewStructure).toHaveBeenCalledOnce();expect(onSave).not.toHaveBeenCalled();
});

it('saves floor color and length/position locks through the same inspector history',async()=>{
  const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave}/>);
  expect(screen.getByLabelText('Floor color')).toHaveValue('#ffffff');
  fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());expect(onSave.mock.calls[0][0].floorplan.floor_color).toBe('#d8e4f0');
  fireEvent.click(screen.getByText('Select wall'));fireEvent.click(screen.getByLabelText('Lock wall length'));
  await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(2));expect(screen.getByLabelText('Length (m)')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Lock wall position'));
  await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(3));expect(screen.getByLabelText('Angle (°)')).toBeDisabled();
  expect(onSave.mock.calls[2][0].floorplan.walls[0]).toMatchObject({length_locked:true,locked_length:20,position_locked:true,locked_line:[[0,0],[20,0]]});
  fireEvent.click(screen.getByText('Undo'));await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(4));
  expect(onSave.mock.calls[3][0].floorplan.walls[0].position_locked).not.toBe(true);
},15000);

it('coalesces validated venue changes into one project save after inactivity',async()=>{
  const onSave=vi.fn().mockResolvedValue({}),view=render(<Harness onSave={onSave}/>);
  await waitFor(()=>expect(canvasApi.previewStructure).toHaveBeenCalledOnce());
  vi.useFakeTimers();
  try{
    fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#e8eef5'}});
    await act(async()=>vi.advanceTimersByTimeAsync(180));expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Floor color'),{target:{value:'#d8e4f0'}});
    await act(async()=>vi.advanceTimersByTimeAsync(180));
    await act(async()=>vi.advanceTimersByTimeAsync(999));expect(onSave).not.toHaveBeenCalled();
    await act(async()=>vi.advanceTimersByTimeAsync(1));expect(onSave).toHaveBeenCalledOnce();expect(onSave.mock.calls[0][0].floorplan.floor_color).toBe('#d8e4f0');
  }finally{view.unmount();vi.useRealTimers();}
});

it('renders Room width and Room length preset inputs in Add room',()=>{
  render(<Harness/>);
  const widthInput=screen.getByRole('spinbutton',{name:/^Room width/});
  const lengthInput=screen.getByRole('spinbutton',{name:/^Room length/});
  expect(widthInput).toHaveValue(6);
  expect(lengthInput).toHaveValue(4);
  fireEvent.change(widthInput,{target:{value:'14'}});
  fireEvent.change(lengthInput,{target:{value:'16'}});
  expect(widthInput).toHaveValue(14);
  expect(lengthInput).toHaveValue(16);
});

it('allows deleting the last room and restoring it with Undo',async()=>{
  const closedRoom={width:20,height:15,doors:[],floorplan:{nodes:[{id:'n0',x:0,y:0},{id:'n1',x:10,y:0},{id:'n2',x:10,y:10},{id:'n3',x:0,y:10}],walls:[{id:'w0',start:'n0',end:'n1',thickness:.2},{id:'w1',start:'n1',end:'n2',thickness:.2},{id:'w2',start:'n2',end:'n3',thickness:.2},{id:'w3',start:'n3',end:'n0',thickness:.2}],openings:[],features:[],spaces:[{id:'hall',name:'Hall A',seed:[5,5],use:'event',active:true}],groups:[],dimensions:[]},boundary:{revision:'initial',architecture:{spaces:[{id:'hall',name:'Hall A',area:100,polygon:{type:'Polygon',coordinates:[[[0,0],[10,0],[10,10],[0,10],[0,0]]]}}],walls:[],features:[],openings:[],dimensions:[]}}};
  const onSave=vi.fn().mockResolvedValue({});
  render(<Harness source={closedRoom} onSave={onSave}/>);
  fireEvent.click(screen.getByText('Select Hall A'));
  fireEvent.click(screen.getByText('Delete room'));
  await waitFor(()=>expect(JSON.parse(screen.getByTestId('structure').dataset.graph).walls).toEqual([]));
  expect(JSON.parse(screen.getByTestId('structure').dataset.graph).spaces).toEqual([]);
  fireEvent.click(screen.getByText('Undo'));
  await waitFor(()=>expect(JSON.parse(screen.getByTestId('structure').dataset.graph).spaces).toHaveLength(1));
});

it('shows prominent structure hint with highlighted kbd keycaps when clicking a structure or tool',()=>{
  render(<Harness/>);
  fireEvent.click(screen.getByText('Select Hall A'));
  const hint=screen.getByText(/Drag to edit/).closest('p');
  expect(hint).toHaveTextContent(/Arrows.*Shift.*Delete.*Esc/);
  expect(Array.from(hint.querySelectorAll('kbd')).map(k=>k.textContent)).toEqual(['Arrows','Shift','Delete','Esc']);
  fireEvent.click(screen.getByText('Wall'));
  const wallHint=screen.getByText(/Click points on the canvas/).closest('p');
  expect(Array.from(wallHint.querySelectorAll('kbd')).map(k=>k.textContent)).toEqual(['Enter','Esc']);
});

it('replaces Room with Arc in Structure and creates a curved wall in 3 clicks with single-step Undo',async()=>{
  const empty={width:20,height:15,doors:[],floorplan:{nodes:[],walls:[],openings:[],features:[],spaces:[],groups:[],dimensions:[]},boundary:{revision:'initial',architecture:{spaces:[],walls:[],features:[],openings:[],dimensions:[]}}};
  let clickIndex=0;
  const coords=[{x:50,y:100},{x:250,y:100},{x:150,y:25}];
  const StageHarness=()=>{
    const [active]=useState(true),stage=useRef({getPointerPosition:()=>coords[clickIndex]}),view=useRef({zoom:100,x:0,y:0});
    const venue=useVenueStructure({projectId:7,geometry:empty,onSave:vi.fn(),active,enabled:true,stageRef:stage,viewRef:view,handActive:false,autoSave:false,cacheEnabled:false});
    return <><button onClick={venue.undo} disabled={!venue.canUndo}>Undo</button><button onClick={()=>{venue.click({evt:{button:0},target:stage.current});clickIndex++;}}>Click canvas</button>{venue.scene}{venue.panel}</>;
  };
  render(<StageHarness/>);
  expect(screen.queryByRole('button',{name:'Room'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Arc'}));
  fireEvent.click(screen.getByText('Click canvas'));
  fireEvent.click(screen.getByText('Click canvas'));
  fireEvent.click(screen.getByText('Click canvas'));
  await waitFor(()=>expect(JSON.parse(screen.getByTestId('structure').dataset.graph).walls.length).toBeGreaterThanOrEqual(4));
  fireEvent.click(screen.getByText('Undo'));
  await waitFor(()=>expect(JSON.parse(screen.getByTestId('structure').dataset.graph).walls).toEqual([]));
});

it('does not trigger structure preview or unclosed-loop errors while actively drawing walls until Enter',async()=>{
  const empty={width:20,height:15,doors:[],floorplan:{nodes:[],walls:[],openings:[],features:[],spaces:[],groups:[],dimensions:[]},boundary:{revision:'initial',architecture:{spaces:[],walls:[],features:[],openings:[],dimensions:[]}}};
  const previewRequest=vi.fn().mockRejectedValue(new Error('Close the outer wall loop to create floor space.'));
  let clickIndex=0;
  const coords=[{x:50,y:50},{x:200,y:50}];
  const DrawHarness=()=>{
    const [active]=useState(true),stage=useRef({getPointerPosition:()=>coords[clickIndex]}),view=useRef({zoom:100,x:0,y:0});
    const venue=useVenueStructure({projectId:7,geometry:empty,onSave:vi.fn(),active,enabled:true,stageRef:stage,viewRef:view,handActive:false,previewRequest,autoSave:false,cacheEnabled:false});
    return <><button onClick={()=>{venue.click({evt:{button:0},target:stage.current});clickIndex++;}}>Click canvas</button>{venue.overlays}{venue.panel}</>;
  };
  render(<DrawHarness/>);
  await waitFor(()=>expect(previewRequest).toHaveBeenCalledOnce());
  previewRequest.mockClear();
  fireEvent.click(screen.getByRole('button',{name:'Wall'}));
  fireEvent.click(screen.getByText('Click canvas'));
  fireEvent.click(screen.getByText('Click canvas'));
  await new Promise(r=>setTimeout(r,250));
  expect(previewRequest).not.toHaveBeenCalled();
  expect(screen.queryByText(/Close the outer wall loop/)).toBeNull();
  fireEvent.keyDown(window,{key:'Enter'});
  await waitFor(()=>expect(previewRequest).toHaveBeenCalledOnce());
  expect(await screen.findByText('Close the outer wall loop to create floor space.')).toBeVisible();
});

it('applies Move / rotate whole plan automatically on input change without Apply transform',async()=>{
  render(<Harness/>);
  fireEvent.click(screen.getByRole('tab',{name:'Plan'}));
  fireEvent.click(screen.getByRole('button',{name:'Move / rotate whole plan'}));
  expect(screen.queryByRole('button',{name:'Apply transform'})).toBeNull();
  const moveX=screen.getByRole('spinbutton',{name:/^Move X/});
  fireEvent.change(moveX,{target:{value:'2'}});
  await waitFor(()=>expect(JSON.parse(screen.getByTestId('structure').dataset.graph).nodes[0].x).toBe(2));
});
