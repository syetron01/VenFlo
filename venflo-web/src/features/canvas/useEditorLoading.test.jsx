import { act,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider,useSelector } from 'react-redux';
import { beforeEach,expect,it,vi } from 'vitest';
import assetReducer from '../../store/assetSlice';
import projectReducer,{updatePlacement} from '../../store/projectSlice';
import { canvasApi } from '../../api/endpoints';
import { preloadArtwork } from '../../utils/assetArtwork';
import useEditorLoading from './useEditorLoading';
import EditorLoadingScreen from './EditorLoadingScreen';
import { clearAllEditorCaches } from './editorCache';

vi.mock('../../api/endpoints',()=>({canvasApi:{listAssets:vi.fn(),listVenueTypes:vi.fn(),listPlacements:vi.fn()}}));
vi.mock('../../utils/assetArtwork',()=>({preloadArtwork:vi.fn()}));
const assets=[{Asset_ID:1,Asset_Name:'Desk',Asset_Width:2,Asset_Length:1},{Asset_ID:2,Asset_Name:'Chair',Asset_Width:.5,Asset_Length:.5}];
const row={Asset_ID:1,AsstP_ID:1,Proj_ID:1,AsstP_X:2,AsstP_Y:2};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const EMPTY=[];
function Harness({id='1'}){
  const {projects,placements}=useSelector(state=>state.projects),project=projects.find(p=>String(p.Proj_ID)===id);
  const loading=useEditorLoading(id,project,placements[id]||EMPTY);
  return loading.blocked?<EditorLoadingScreen projectName={project?.Proj_Name} {...loading} onRetry={loading.retry}/>:<p>Layout ready {id}</p>;
}
function setup(projects=[{Proj_ID:1,Proj_Name:'Test Hall'}]){
  const store=configureStore({reducer:{assets:assetReducer,projects:projectReducer},preloadedState:{projects:{...projectReducer(undefined,{type:'init'}),projects}}});
  const view=render(<Provider store={store}><Harness/></Provider>);
  return {store,rerender:id=>view.rerender(<Provider store={store}><Harness id={id}/></Provider>)};
}
beforeEach(()=>{
  vi.clearAllMocks();clearAllEditorCaches();canvasApi.listAssets.mockResolvedValue(assets);canvasApi.listVenueTypes.mockResolvedValue([]);canvasApi.listPlacements.mockResolvedValue([row]);preloadArtwork.mockResolvedValue();
});

it('waits for the catalog, placements and placed-asset artwork before showing the layout',async()=>{
  const library=deferred(),placements=deferred(),images=deferred();
  canvasApi.listAssets.mockReturnValue(library.promise);canvasApi.listPlacements.mockReturnValue(placements.promise);preloadArtwork.mockReturnValue(images.promise);
  setup();expect(screen.getByText('Loading the asset library…')).toBeVisible();
  await act(async()=>library.resolve(assets));expect(screen.getByText('Loading placed assets…')).toBeVisible();
  await act(async()=>placements.resolve([row]));expect(screen.getByText('Preparing asset artwork…')).toBeVisible();
  expect(screen.queryByText('Layout ready 1')).toBeNull();
  expect(preloadArtwork.mock.calls[0][0].map(a=>a.Asset_ID)).toEqual([1]);
  await act(async()=>images.resolve());expect(await screen.findByText('Layout ready 1')).toBeVisible();
});
it('does not let an earlier venue response declare the asset catalog ready',async()=>{
  const library=deferred();canvasApi.listAssets.mockReturnValue(library.promise);
  canvasApi.listVenueTypes.mockResolvedValue([{Vntyp_ID:5,Vntyp_Name:'Hall'}]);
  const {store}=setup([{Proj_ID:1,Proj_Name:'Test Hall',Proj_VenueTypeID:5}]);
  await waitFor(()=>expect(store.getState().assets.venueLoadStatus).toBe('succeeded'));
  expect(store.getState().assets.assetLoadStatus).toBe('loading');
  expect(screen.getByText('Loading the asset library…')).toBeVisible();
  await act(async()=>library.resolve(assets));expect(await screen.findByText('Layout ready 1')).toBeVisible();
});
it('shows a retryable error when placements fail and opens after retry',async()=>{
  canvasApi.listPlacements.mockRejectedValueOnce(new Error('Could not reach the server.'));
  setup();expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
  fireEvent.click(screen.getByRole('button',{name:'Retry loading'}));
  expect(await screen.findByText('Layout ready 1')).toBeVisible();expect(canvasApi.listPlacements).toHaveBeenCalledTimes(2);
});
it('retries a failed asset catalog without leaving an endless loading overlay',async()=>{
  canvasApi.listAssets.mockRejectedValueOnce(new Error('Asset library unavailable.'));
  setup();expect(await screen.findByRole('alert')).toHaveTextContent('Asset library unavailable.');
  fireEvent.click(screen.getByRole('button',{name:'Retry loading'}));
  expect(await screen.findByText('Layout ready 1')).toBeVisible();expect(canvasApi.listAssets).toHaveBeenCalledTimes(2);
});
it('opens an empty project and empty catalog successfully',async()=>{
  canvasApi.listAssets.mockResolvedValue([]);canvasApi.listPlacements.mockResolvedValue([]);
  setup();expect(await screen.findByText('Layout ready 1')).toBeVisible();expect(preloadArtwork).toHaveBeenCalledWith([]);
});
it('does not cover the canvas again when a placed asset is moved',async()=>{
  const {store}=setup();await screen.findByText('Layout ready 1');
  await act(async()=>store.dispatch(updatePlacement({projectId:1,placementId:1,updates:{AsstP_X:4}})));
  expect(screen.getByText('Layout ready 1')).toBeVisible();expect(preloadArtwork).toHaveBeenCalledOnce();
});
it('ignores artwork from a previous project when navigating between projects',async()=>{
  const first=deferred(),second=deferred();preloadArtwork.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const {rerender}=setup([{Proj_ID:1,Proj_Name:'First'},{Proj_ID:2,Proj_Name:'Second'}]);
  await waitFor(()=>expect(preloadArtwork).toHaveBeenCalledOnce());
  rerender('2');await waitFor(()=>expect(preloadArtwork).toHaveBeenCalledTimes(2));
  await act(async()=>first.resolve());expect(screen.queryByText('Layout ready 2')).toBeNull();
  await act(async()=>second.resolve());expect(await screen.findByText('Layout ready 2')).toBeVisible();
});
it('reports missing asset definitions instead of silently dropping placed assets',async()=>{
  canvasApi.listAssets.mockResolvedValue([]);setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('Some placed assets could not be found');expect(preloadArtwork).not.toHaveBeenCalled();
});
it('does not show a loading screen when returning to an already opened project',async()=>{
  const {store}=setup();
  expect(await screen.findByText('Layout ready 1')).toBeVisible();
  const next=render(<Provider store={store}><Harness id="1"/></Provider>);
  expect(screen.getAllByText('Layout ready 1').length).toBeGreaterThan(0);
  expect(next.queryByRole('progressbar',{name:'Layout loading progress'})).toBeNull();
});
it('silently refreshes placements in background when returning to cached project',async()=>{
  const {store}=setup();
  expect(await screen.findByText('Layout ready 1')).toBeVisible();
  expect(canvasApi.listPlacements).toHaveBeenCalledTimes(1);
  render(<Provider store={store}><Harness id="1"/></Provider>);
  expect(screen.getAllByText('Layout ready 1').length).toBeGreaterThan(0);
  await waitFor(()=>expect(canvasApi.listPlacements).toHaveBeenCalledTimes(2));
});
