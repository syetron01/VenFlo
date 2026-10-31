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
function Harness({onSave,onReady,source=geometry,startActive=true,admin=false,previewRequest}){const[active,setActive]=useState(startActive),stage=useRef(null),view=useRef({zoom:100,x:0,y:0});const venue=useVenueStructure({projectId:7,geometry:source,onSave,onReady,active,enabled:true,stageRef:stage,viewRef:view,handActive:false,previewRequest,autoSave:!admin,cacheEnabled:!admin,structuralOnly:admin});return <><button onClick={()=>setActive(v=>!v)}>Toggle Venue</button><button onClick={venue.undo} disabled={!venue.canUndo}>Undo</button><button onClick={venue.redo} disabled={!venue.canRedo}>Redo</button>{venue.scene}{active&&venue.panel}</>;}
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
  expect(screen.getByLabelText('Feature type')).toHaveValue('column');
  fireEvent.change(screen.getByLabelText('Feature type'),{target:{value:'stage'}});
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].floorplan.features[0].kind).toBe('stage');
});
it('keeps admin template edits local until Save template and hides project-only tools',async()=>{
  const onSave=vi.fn(),previewRequest=vi.fn(async(_id,draft)=>({...geometry,...draft,boundary:geometry.boundary}));
  const rendered=render(<Harness onSave={onSave} admin previewRequest={previewRequest}/>);
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});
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
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});
  expect(await screen.findByText('Wall wall has invalid geometry.')).toBeVisible();
  expect(screen.getByLabelText('Wall type')).toBeInTheDocument();
});
it('keeps invalid changes editable and does not persist invalid geometry',async()=>{
  const onSave=vi.fn();canvasApi.previewStructure.mockRejectedValue(new Error('Close the outer wall loop.'));render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});expect(await screen.findByText('Close the outer wall loop.')).toBeVisible();expect(onSave).not.toHaveBeenCalled();expect(screen.getByText('Wall')).toBeEnabled();
});
it('retains the current draft when closing and reopening Venue',async()=>{
  const onSave=vi.fn().mockResolvedValue({});render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});fireEvent.click(screen.getByText('Toggle Venue'));await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());fireEvent.click(screen.getByText('Toggle Venue'));expect(screen.getByLabelText('Overall width (m)')).toHaveValue(22);
});
it('reports a failed project save instead of claiming the draft was saved',async()=>{
  const onSave=vi.fn().mockRejectedValue('Network unavailable');render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});
  expect(await screen.findByText('Network unavailable')).toBeVisible();expect(screen.getByText('Retry saving valid changes')).toBeEnabled();
});
it('flushes the last edit when leaving during the preview debounce',async()=>{
  const onSave=vi.fn().mockResolvedValue({}),view=render(<Harness onSave={onSave}/>);
  fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});view.unmount();
  await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());expect(onSave.mock.calls[0][0].width).toBe(22);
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
    fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'21'}});
    await act(async()=>vi.advanceTimersByTimeAsync(180));expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Overall width (m)'),{target:{value:'22'}});
    await act(async()=>vi.advanceTimersByTimeAsync(180));
    await act(async()=>vi.advanceTimersByTimeAsync(999));expect(onSave).not.toHaveBeenCalled();
    await act(async()=>vi.advanceTimersByTimeAsync(1));expect(onSave).toHaveBeenCalledOnce();expect(onSave.mock.calls[0][0].width).toBe(22);
  }finally{view.unmount();vi.useRealTimers();}
});
