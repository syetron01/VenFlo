import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BlueprintReview from './BlueprintReview';
import { blueprintApi, captureApi } from '../../api/endpoints';

const {dispatch}=vi.hoisted(()=>({dispatch:vi.fn()}));
vi.mock('react-redux',()=>({useDispatch:()=>dispatch}));
vi.mock('../../api/endpoints',()=>({blueprintApi:{apply:vi.fn()},captureApi:{get:vi.fn()}}));
vi.mock('../../store/projectSlice',()=>({fetchProjects:()=>({type:'fetchProjects'})}));
vi.mock('../canvas/LayoutPreview',()=>({default:({venue})=><div>Draft preview: {venue.width} m</div>}));
vi.mock('./captureUi',()=>({CaptureImg:()=> <img alt="Original blueprint"/>}));
const geometry={width:16,height:12,boundary:{kind:'polygon',points:[[0,0],[16,0],[16,12],[0,12]]},doors:[],columns:[],partitions:[]};
function mount(){return render(<MemoryRouter initialEntries={['/planner/projects/7/review?source=blueprint']}><Routes>
  <Route path="/planner/projects/:id/review" element={<BlueprintReview projectId="7"/>}/><Route path="/planner/projects/:id/editor" element={<div>Layout Editor opened</div>}/></Routes></MemoryRouter>);}
beforeEach(()=>{vi.clearAllMocks();dispatch.mockReturnValue({unwrap:()=>Promise.resolve([])});
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:3,geometry,scale_basis:'drawing_dimensions',issues:[]}});});
it('previews the unapplied draft and approves only on Continue to Layout Editor',async()=>{
  blueprintApi.apply.mockResolvedValue({});mount();
  expect(await screen.findByText('Draft preview: 16 m')).toBeVisible();expect(blueprintApi.apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Continue to Layout Editor'}));
  expect(await screen.findByText('Layout Editor opened')).toBeVisible();
  expect(blueprintApi.apply).toHaveBeenCalledWith('7',3,true);
});
it('stays at review when approval fails',async()=>{
  blueprintApi.apply.mockRejectedValue(new Error('Draft changed; reload review'));mount();await screen.findByText('Draft preview: 16 m');
  fireEvent.click(screen.getByRole('button',{name:'Continue to Layout Editor'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft changed');expect(screen.queryByText('Layout Editor opened')).not.toBeInTheDocument();
});
it('labels estimated dimensions without adding another approval step',async()=>{
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:3,geometry,scale_basis:'estimated',issues:[]}});mount();
  expect(await screen.findByText(/Dimensions are estimated by Gemini/)).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeEnabled();
});
it('does not offer approval when there is no generated geometry',async()=>{
  captureApi.get.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:1}});mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload and analyze');
  expect(screen.getByRole('button',{name:'Continue to Layout Editor'})).toBeDisabled();
});
