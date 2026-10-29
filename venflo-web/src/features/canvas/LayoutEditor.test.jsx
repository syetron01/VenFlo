import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LayoutEditor from './LayoutEditor';
import projectReducer from '../../store/projectSlice';
import assistantReducer from '../../store/assistantSlice';
import { canvasApi } from '../../api/endpoints';
import { addRoomPreset } from './floorplanTools';
import { roomFaces,previewBoundary } from './floorplanInteraction';
const {flushVenue}=vi.hoisted(()=>({flushVenue:vi.fn()}));
vi.mock('./useVenueStructure',async original=>{
  const {default:useVenueStructure}=await original();
  return {default:function useTestVenueStructure(args){return {...useVenueStructure(args),flush:flushVenue};}};
});
vi.mock('../planner/SaveVersionModal',()=>({default:()=> <div role="dialog" aria-label="Save version">Version checkpoint</div>}));

vi.mock('../../api/endpoints', async (original) => ({ ...await original(), canvasApi: {
  listPlacements: vi.fn(), addPlacement: vi.fn(), updatePlacement: vi.fn(), removePlacement: vi.fn(),previewStructure:vi.fn(),
} }));
vi.mock('./AssetPlacementChat', () => ({ default: () => null }));
vi.mock('./BlueprintVenue', () => ({ default: () => null }));
vi.mock('./DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('./AssetSprite', () => ({ default: () => null }));
vi.mock('./AssetLabel', () => ({ default: ({ visible }) => visible ? <span data-testid="asset-name">Asset name</span> : null }));
vi.mock('./AssetTransformControls', () => ({ default: ({ placement, size, enabled, onCommit }) => enabled && placement
  ? <button data-testid="resize-selection" onClick={() => onCommit(placement.AsstP_ID,
    { AsstP_X: placement.AsstP_X, AsstP_Y: placement.AsstP_Y, AsstP_Width: size.w, AsstP_Height: size.h, AsstP_Rotation: placement.AsstP_Rotation || 0 },
    { AsstP_X: placement.AsstP_X, AsstP_Y: placement.AsstP_Y, AsstP_Width: 3, AsstP_Height: 2, AsstP_Rotation: 45 })}>Resize selection</button> : null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('react-konva', async () => {
  const { useImperativeHandle } = await import('react');
  const Stub = ({ children,name,data,fill,onClick }) => <div data-testid={name} data-path={data} data-fill={fill} onClick={evt=>onClick?.({evt})}>{children}</div>;
  const Group = ({ children, draggable, onClick, onDblClick, onDragStart, onDragMove, onDragEnd, x, y, ref }) => {
    const node = { x: () => x, y: () => y, position: vi.fn(), clearCache: vi.fn(), isCached: () => false };
    useImperativeHandle(ref, () => node);
    return <div data-testid={draggable ? 'asset' : undefined} data-x={x} data-y={y}
      onClick={(evt) => onClick?.({ evt })}
      onDoubleClick={(evt) => onDblClick?.({ evt })}
      onMouseDown={() => onDragStart?.()}
      onMouseMove={(evt) => onDragMove?.({ evt, target: node })}
      onMouseUp={(evt) => onDragEnd?.({ evt, target: node })}>{children}</div>;
  };
  return { Stage: Stub, Layer: Stub, Group, Circle: Stub, Line: Stub, Rect: Stub,Path:Stub,Text:Stub,Image:Stub };
});

const asset = { Asset_ID: 1, Asset_Name: 'Table', Asset_Category: 'Furniture', Asset_Dimensions: { width: 2, height: 1 } };
const rows = [
  { AsstP_ID: 11, Proj_ID: 14, Asset_ID: 1, AsstP_X: 1, AsstP_Y: 1, AsstP_Width: 2, AsstP_Height: 1 },
  { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 5, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1 },
];
beforeEach(() => {
  vi.clearAllMocks();
  flushVenue.mockResolvedValue(true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 600, height: 500, left: 0, top: 0 });
  canvasApi.listPlacements.mockResolvedValue(rows);
  canvasApi.updatePlacement.mockResolvedValue({});
  canvasApi.removePlacement.mockResolvedValue({});
  canvasApi.previewStructure.mockRejectedValue(new Error('Fixture preview unavailable'));
  let nextId = 100;
  canvasApi.addPlacement.mockImplementation(async (projectId, placement) => ({ ...placement, Proj_ID: projectId, AsstP_ID: nextId++ }));
});
function setup() {
  const store = configureStore({
    reducer: { projects: projectReducer, assistant: assistantReducer,
      auth: () => ({ currentUser: { User_ID: 1, User_Tier: 'free' } }),
      assets: () => ({ assets: [asset], venueTypes: [] }) },
    preloadedState: { projects: { projects: [{ Proj_ID: 14, Proj_Name: 'Test Hall',
      Proj_CustomDimensions: { width: 20, height: 15, doors: [], windows: [] } }], placements: {} } },
  });
  render(<Provider store={store}><MemoryRouter initialEntries={['/planner/projects/14/editor']}>
    <Routes><Route path="/planner/projects/:id/editor" element={<LayoutEditor />} /></Routes>
  </MemoryRouter></Provider>);
  return store;
}
async function ready() {
  const items = await screen.findAllByTestId('asset',{}, {timeout:5000});
  const canvas = screen.getByRole('region', { name: 'Layout canvas' });
  act(() => canvas.focus());
  return { items, canvas };
}

describe('editor keyboard and history', () => {
  it('keeps one venue drawing and asset scale across tabs and selects an opening from Asset mode',async()=>{
    const graph=addRoomPreset({nodes:[],walls:[],spaces:[],openings:[],features:[],groups:[],dimensions:[]},'square',[0,0],20,15);
    graph.openings.push({id:'test-window',kind:'window',wall_id:graph.walls[0].id,position:5,width:2,usable:true});
    const geometry={width:20,height:15,floorplan:graph,doors:[],windows:[],boundary:{...previewBoundary(graph,roomFaces(graph)),revision:'shared-scene'}};
    canvasApi.previewStructure.mockResolvedValue(geometry);setup();await ready();
    const room=await screen.findByTestId(`room-${graph.spaces[0].id}`),path=room.dataset.path;
    expect(room).toHaveAttribute('data-fill','#FFFFFF');
    const assets=screen.getAllByTestId('asset').map(n=>[n.dataset.x,n.dataset.y]);
    // Groups rotate about their centres; the stored positions remain top-left.
    expect(assets).toEqual([['50','37.5'],['150','87.5']]);
    fireEvent.click(screen.getByRole('button',{name:'Venue',exact:true}));expect(room.dataset.path).toBe(path);
    fireEvent.click(screen.getByRole('button',{name:'Asset',exact:true}));expect(room.dataset.path).toBe(path);
    expect(screen.getAllByTestId('asset').map(n=>[n.dataset.x,n.dataset.y])).toEqual(assets);
    expect(document.querySelector('[data-path]')).toBeTruthy();
    fireEvent.click(screen.getByTestId('opening-hit-test-window'));
    expect(screen.getByLabelText('Clear width (m)')).toHaveValue(2);
    expect(document.getElementById('editor-inspector-content')).not.toHaveAttribute('hidden');
    expect(screen.getByRole('button',{name:'Venue',exact:true})).toHaveAttribute('aria-expanded','true');
  });
  it('shows loading and blocks canvas commands until placed assets have loaded',async()=>{
    let finish;canvasApi.listPlacements.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
    setup();expect(screen.getByRole('progressbar',{name:'Layout loading progress'})).toBeVisible();
    expect(screen.queryAllByTestId('asset')).toHaveLength(0);
    const canvas=screen.getByRole('region',{name:'Layout canvas'});
    act(()=>canvas.focus());fireEvent.keyDown(canvas,{key:'d',ctrlKey:true});expect(canvasApi.addPlacement).not.toHaveBeenCalled();
    await act(async()=>finish(rows));await ready();expect(screen.queryByRole('progressbar',{name:'Layout loading progress'})).toBeNull();
  });
  it('offers a loading retry when opening the project fails',async()=>{
    canvasApi.listPlacements.mockRejectedValueOnce(new Error('Project assets could not be loaded.'));
    setup();expect(await screen.findByRole('alert')).toHaveTextContent('Project assets could not be loaded.');
    expect(screen.queryAllByTestId('asset')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button',{name:'Retry loading'}));await ready();
    expect(screen.queryByRole('button',{name:'Retry loading'})).toBeNull();
  });
  it('supports Shift-selection, moves a group by metres and undoes it as one action', async () => {
    const store = setup(), { items, canvas } = await ready();
    fireEvent.click(items[0]); fireEvent.click(items[1], { shiftKey: true });
    expect(screen.getAllByText(/2 assets selected/).length).toBe(2);
    fireEvent.keyDown(canvas, { key: 'ArrowRight', shiftKey: true });
    expect(store.getState().projects.placements[14].map((p) => p.AsstP_X)).toEqual([2, 6]);
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    expect(store.getState().projects.placements[14].map((p) => p.AsstP_X)).toEqual([1, 5]);
    fireEvent.keyDown(canvas, { key: 'z', metaKey: true, shiftKey: true });
    expect(store.getState().projects.placements[14].map((p) => p.AsstP_X)).toEqual([2, 6]);
  });

  it('preserves group spacing at the room boundary', async () => {
    const store = setup(), { canvas } = await ready();
    fireEvent.keyDown(canvas, { key: 'a', ctrlKey: true });
    for (let i = 0; i < 8; i++) fireEvent.keyDown(canvas, { key: 'ArrowLeft', shiftKey: true });
    expect(store.getState().projects.placements[14].map((p) => p.AsstP_X)).toEqual([0, 4]);
  });

  it('restores deleted assets with new IDs and can undo an earlier move against those IDs', async () => {
    const store = setup(), { items, canvas } = await ready();
    fireEvent.click(items[0]);
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    fireEvent.keyDown(canvas, { key: 'Delete' });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(1));
    await waitFor(() => expect(screen.getByTitle('Undo (Ctrl/Cmd+Z)')).toBeEnabled());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(2));
    await waitFor(() => expect(screen.getByTitle('Undo (Ctrl/Cmd+Z)')).toBeEnabled());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14].find((p) => p.AsstP_ID === 100)?.AsstP_X).toBe(1));
    expect(canvasApi.removePlacement).toHaveBeenCalledWith(14, 11);
  });

  it('duplicates selected assets, supports undo/redo and ignores editing keys in form fields', async () => {
    const store = setup(), { items, canvas } = await ready();
    fireEvent.click(items[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Properties', exact: true }));
    const input = screen.getAllByRole('textbox').find((element) => !element.placeholder);
    act(() => input.focus());
    fireEvent.keyDown(input, { key: 'Delete' });
    fireEvent.keyDown(input, { key: 'd', ctrlKey: true });
    expect(canvasApi.removePlacement).not.toHaveBeenCalled();
    expect(canvasApi.addPlacement).not.toHaveBeenCalled();
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: 'd', ctrlKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(3));
    await waitFor(() => expect(screen.getByTitle('Undo (Ctrl/Cmd+Z)')).toBeEnabled());
    expect(store.getState().projects.placements[14].at(-1)).toMatchObject({ AsstP_X: 1.5, AsstP_Y: 1.5 });
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(2));
    await waitFor(() => expect(screen.getByTitle('Redo (Ctrl/Cmd+Shift+Z)')).toBeEnabled());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(3));
  });

  it('puts project actions and Layers in the project menu with one set of zoom controls', async () => {
    setup(); await ready();
    expect(screen.getAllByRole('button', { name: 'Zoom in', exact: true })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Zoom out', exact: true })).toHaveLength(1);
    expect(screen.queryByText(/MAIN HALL/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Test Hall — Layout Editor menu' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Save version', 'Snapshot / Export', 'Layers']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Layers' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.getElementById('editor-layers')).not.toHaveAttribute('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Close layers' }));
    expect(document.getElementById('editor-layers')).toHaveAttribute('hidden');
  });
  it('waits for structural saving before opening a version checkpoint',async()=>{
    setup();await ready();let finish;
    flushVenue.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Save version'}));
    expect(flushVenue).toHaveBeenCalledOnce();expect(screen.queryByRole('dialog')).toBeNull();
    await act(async()=>finish(true));expect(await screen.findByRole('dialog',{name:'Save version'})).toBeVisible();
  });
  it('does not create a checkpoint when structural validation or saving fails',async()=>{
    setup();await ready();flushVenue.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Save version'}));
    await waitFor(()=>expect(flushVenue).toHaveBeenCalledOnce());expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens, switches and closes inspector content by clicking its tabs', async () => {
    setup(); const { items } = await ready();
    const venue = screen.getByRole('button', { name: 'Venue', exact: true });
    const assetTab = screen.getByRole('button', { name: 'Asset', exact: true });
    const properties = screen.getByRole('button', { name: 'Properties', exact: true });
    const content = document.getElementById('editor-inspector-content');
    expect(content).toHaveAttribute('hidden');
    fireEvent.click(assetTab);
    expect(assetTab).toHaveAttribute('aria-expanded', 'true');
    expect(content).not.toHaveAttribute('hidden');
    fireEvent.click(assetTab);
    expect(content).toHaveAttribute('hidden');
    fireEvent.click(venue);
    expect(venue).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('button',{name:'Structure',exact:true})).toBeNull();
    expect(screen.queryByText('Venue structure')).toBeNull();
    expect(screen.getByRole('toolbar',{name:'Venue drawing tools'})).toBeVisible();
    expect(screen.getAllByRole('button',{name:'Zoom in',exact:true})).toHaveLength(1);
    fireEvent.click(properties);
    expect(venue).toHaveAttribute('aria-expanded', 'false');
    expect(properties).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(properties);
    expect(content).toHaveAttribute('hidden');
    fireEvent.click(items[1]);
    expect(content).toHaveAttribute('hidden');
    fireEvent.doubleClick(items[1]);
    expect(content).not.toHaveAttribute('hidden');
    expect(properties).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByDisplayValue('5')).toBeVisible();
    expect(screen.getByDisplayValue('3')).toBeVisible();
    fireEvent.doubleClick(items[0]);
    expect(properties).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByDisplayValue('1').length).toBeGreaterThan(0);
  });

  it('saves a resize/rotation together and restores both dimensions and rotation with undo', async () => {
    const store = setup(), { items, canvas } = await ready();
    fireEvent.click(items[0]);
    fireEvent.click(screen.getByTestId('resize-selection'));
    expect(store.getState().projects.placements[14][0]).toMatchObject({ AsstP_Width: 3, AsstP_Height: 2, AsstP_Rotation: 45 });
    expect(canvasApi.updatePlacement).toHaveBeenCalledTimes(1);
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    expect(store.getState().projects.placements[14][0]).toMatchObject({ AsstP_Width: 2, AsstP_Height: 1, AsstP_Rotation: 0 });
  });

  it('toggles placed-asset names from the toolbar', async () => {
    setup(); await ready();
    const toggle = screen.getByRole('button', { name: 'Asset names' });
    expect(screen.getAllByTestId('asset-name')).toHaveLength(2);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByTestId('asset-name')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(screen.getAllByTestId('asset-name')).toHaveLength(2);
  });
});
