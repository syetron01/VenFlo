import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BlueprintReview from './BlueprintReview';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { getCachedEditorTab } from '../canvas/editorCache';

const {dispatch}=vi.hoisted(()=>({dispatch:vi.fn()}));
vi.mock('react-redux',()=>({useDispatch:()=>dispatch}));
vi.mock('../../api/endpoints',()=>({blueprintApi:{apply:vi.fn(),save:vi.fn()},captureApi:{get:vi.fn()}}));
vi.mock('../../store/projectSlice',()=>({fetchProjects:()=>({type:'fetchProjects'})}));
vi.mock('../canvas/LayoutPreview',()=>({default:({venue})=><div>Draft preview: {venue.width} m</div>}));
vi.mock('./captureUi',()=>({CaptureImg:()=> <img alt="Original blueprint"/>}));
vi.mock('./BlueprintDraftEditor',()=>({default:({onSaved,sourceDraft})=><button onClick={()=>onSaved({...sourceDraft,revision:sourceDraft.revision+1,quality:{status:'ready',blockers:[],warnings:[],source_room_count:1,generated_room_count:1}})}>Save corrected draft</button>}));
const geometry={
  width:16,
  height:12,
  boundary:{kind:'polygon',points:[[0,0],[16,0],[16,12],[0,12]]},
  doors:[],
  columns:[],
  partitions:[],
  floorplan:{
    nodes:[{id:'n1',x:0,y:0},{id:'n2',x:16,y:0},{id:'n3',x:16,y:12},{id:'n4',x:0,y:12}],
    walls:[
      {id:'w1',start:'n1',end:'n2',kind:'fixed'},
      {id:'w2',start:'n2',end:'n3',kind:'fixed'},
      {id:'w3',start:'n3',end:'n4',kind:'fixed'},
      {id:'w4',start:'n4',end:'n1',kind:'movable'},
    ],
    openings:[
      {id:'o1',wall_id:'w1',position:4,width:1.8,kind:'door',type:'entrance',style:'double'},
      {id:'o2',wall_id:'w2',position:6,width:2.0,kind:'window',type:'standard'},
      {id:'o3',wall_id:'w3',position:8,width:2.4,kind:'passage',type:'standard'},
    ],
    features:[
      {id:'f1',kind:'column',name:'Column 1',points:[[4,4],[4.6,4],[4.6,4.6],[4,4.6]]},
      {id:'f2',kind:'stage',name:'Main Stage',points:[[6,1],[12,1],[12,4],[6,4]]},
    ],
    spaces:[
      {id:'s1',name:'Main Hall',seed:[8,6],use:'event',active:true},
    ],
    groups:[],
    dimensions:[],
  },
};
function mount(){return render(<MemoryRouter initialEntries={['/planner/projects/7/review?source=blueprint']}><Routes>
  <Route path="/planner/projects/:id/review" element={<BlueprintReview projectId="7"/>}/><Route path="/planner/projects/:id/editor" element={<div>Layout Editor opened</div>}/></Routes></MemoryRouter>);}
beforeEach(()=>{vi.clearAllMocks();dispatch.mockReturnValue({unwrap:()=>Promise.resolve([])});
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:3,geometry,scale_basis:'drawing_dimensions',issues:[]}});});
it('previews the unapplied draft, shows identified element breakdown, and opens Layout Editor on Venue tab',async()=>{
  blueprintApi.apply.mockResolvedValue({});mount();
  expect(await screen.findByText('Draft preview: 16 m')).toBeVisible();expect(blueprintApi.apply).not.toHaveBeenCalled();
  expect(screen.getByText('3 fixed · 1 movable')).toBeVisible();
  expect(screen.getByText('1 windows · 1 passages')).toBeVisible();
  expect(screen.getByText('Column 1, Main Stage')).toBeVisible();
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/I compared the draft/}));
  fireEvent.click(screen.getByRole('button',{name:'Continue to Layout Editor'}));
  expect(await screen.findByText('Layout Editor opened')).toBeVisible();
  expect(blueprintApi.apply).toHaveBeenCalledWith('7',3,true,true);
  expect(getCachedEditorTab('7')).toEqual({rightTab:'venue',inspectorOpen:true,assetMode:'browse'});
});
it('stays at review when approval fails',async()=>{
  blueprintApi.apply.mockRejectedValue(new Error('Draft changed; reload review'));mount();await screen.findByText('Draft preview: 16 m');
  fireEvent.click(screen.getByRole('checkbox',{name:/I compared the draft/}));
  fireEvent.click(screen.getByRole('button',{name:'Continue to Layout Editor'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft changed');expect(screen.queryByText('Layout Editor opened')).not.toBeInTheDocument();
});
it('labels estimated dimensions and requires source review before approval',async()=>{
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:3,geometry,scale_basis:'estimated',issues:[]}});mount();
  expect(await screen.findByText(/Dimensions are estimated by Gemini/)).toBeVisible();
  expect(screen.getByRole('checkbox',{name:/I compared the draft/})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/I compared the draft/}));
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeEnabled();
});
it('blocks a severe source mismatch until a corrected draft is saved',async()=>{
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:3,geometry,width:1000,height:800,image_url:'/capture/media/draft.png',
    quality:{status:'blocked',source_room_count:4,generated_room_count:1,missing_room_names:['Kitchen'],
      blockers:[{code:'rooms_omitted',message:'The source shows 4 named spaces, but the draft contains only 1.'}],warnings:[],
      evidence:{plan_bounds:[50,50,950,950],rooms:[{name:'Kitchen',box:[100,100,200,150]}]}}}});
  blueprintApi.apply.mockResolvedValue({});mount();
  expect(await screen.findByText(/The source shows 4 named spaces/)).toBeVisible();
  expect(screen.getByTestId('source-wall-overlay')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
  expect(screen.getByRole('checkbox',{name:/I compared the draft/})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Correct draft'}));
  fireEvent.click(screen.getByRole('button',{name:'Save corrected draft'}));
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/I compared the draft/}));
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeEnabled();
});
it('lets the planner correct a false source label with an audited reason',async()=>{
  const source_evidence={plan_bounds:[0,0,1000,1000],rooms:[{name:'TITLE BLOCK',area_text:'',box:[10,10,200,50]}]};
  const draft={revision:3,geometry,width:1000,height:800,image_url:'/capture/media/draft.png',source_evidence,
    quality:{status:'blocked',source_room_count:4,generated_room_count:1,
      blockers:[{code:'rooms_omitted',message:'Rooms omitted.'}],warnings:[],evidence:source_evidence}};
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:draft});
  blueprintApi.save.mockResolvedValue({...draft,revision:4,
    evidence_exclusions:[{index:0,reason:'This text is a sheet title, not a room.'}],
    quality:{status:'ready',source_room_count:0,generated_room_count:1,blockers:[],warnings:[],evidence:{rooms:[],plan_bounds:[0,0,1000,1000]}}});
  mount();
  fireEvent.click(await screen.findByText('Check detected source labels (1)'));
  fireEvent.click(screen.getByRole('checkbox',{name:'Not a room label in the source'}));
  fireEvent.change(screen.getByRole('textbox',{name:'Reason for excluding TITLE BLOCK'}),{target:{value:'This text is a sheet title, not a room.'}});
  fireEvent.click(screen.getByRole('button',{name:'Save label corrections'}));
  expect(await screen.findByText('Source checks found no major mismatch')).toBeVisible();
  expect(blueprintApi.save).toHaveBeenCalledWith('7',{revision:3,
    evidence_exclusions:[{index:0,reason:'This text is a sheet title, not a room.'}]});
});
it('does not offer approval when there is no generated geometry',async()=>{
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:1}});mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload and analyze');
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
});
