import { afterEach,beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LayoutEditor from './LayoutEditor';
import projectReducer from '../../store/projectSlice';
import complianceReducer from '../../store/complianceSlice';
import assistantReducer from '../../store/assistantSlice';
import { canvasApi } from '../../api/endpoints';
import { addRoomPreset } from './floorplanTools';
import { roomFaces,previewBoundary } from './floorplanInteraction';
import { clearAllEditorCaches } from './editorCache';
const {flushVenue}=vi.hoisted(()=>({flushVenue:vi.fn()}));
vi.mock('./useVenueStructure',async original=>{
  const {default:useVenueStructure}=await original();
  return {default:function useTestVenueStructure(args){return {...useVenueStructure(args),flush:flushVenue};}};
});
vi.mock('../planner/SaveVersionModal',()=>({default:()=> <div role="dialog" aria-label="Save Version">Version checkpoint</div>}));
vi.mock('../planner/VersionHistoryModal',()=>({default:()=> <div role="dialog" aria-label="Version History">Version history</div>}));
vi.mock('../share/ShareLayoutModal',()=>({default:({onClose})=> <div role="dialog" aria-label="Share Layout"><button onClick={onClose}>Close Share Layout</button></div>}));

vi.mock('../../api/endpoints', async (original) => ({ ...await original(), canvasApi: {
  listPlacements: vi.fn(), addPlacement: vi.fn(), updatePlacement: vi.fn(), removePlacement: vi.fn(),previewStructure:vi.fn(), autoArrange: vi.fn(),
} }));
vi.mock('./AssetPlacementChat', () => ({ default: () => <div data-testid="place-with-ai-view">AI Assistant</div> }));
vi.mock('./BlueprintVenue', () => ({ default: () => null }));
vi.mock('./DragMeasureOverlay', () => ({ default: () => null }));
vi.mock('./AssetSprite', () => ({ default: () => null }));
vi.mock('./AssetLabel', () => ({ default: ({ visible }) => visible ? <span data-testid="asset-name">Asset name</span> : null }));
vi.mock('./AssetTransformControls', () => ({ default: ({ placement, size, enabled, resizeEnabled, onCommit }) => enabled && placement
  ? <button data-testid="resize-selection" data-resize-enabled={String(resizeEnabled)} onClick={() => onCommit(placement.AsstP_ID,
    { AsstP_X: placement.AsstP_X, AsstP_Y: placement.AsstP_Y, AsstP_Width: size.w, AsstP_Height: size.h, AsstP_Rotation: placement.AsstP_Rotation || 0 },
    { AsstP_X: placement.AsstP_X, AsstP_Y: placement.AsstP_Y, AsstP_Width: 3, AsstP_Height: 2, AsstP_Rotation: 45 })}>Resize selection</button> : null }));
vi.mock('../../components/AssetThumbnail', () => ({ default: () => null }));
vi.mock('react-konva', async () => {
  const { useImperativeHandle } = await import('react');
  const Stub = ({ children,name,data,fill,onClick }) => <div data-testid={name} data-path={data} data-fill={fill} onClick={evt=>onClick?.({evt})}>{children}</div>;
  const Group = ({ children,name, draggable, onClick, onDblClick, onDragStart, onDragMove, onDragEnd, x, y, ref }) => {
    const node = { x: () => x, y: () => y, position: vi.fn(), clearCache: vi.fn(), isCached: () => false };
    useImperativeHandle(ref, () => node);
    return <div data-testid={name|| (draggable ? 'asset' : undefined)} data-x={x} data-y={y}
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
  clearAllEditorCaches();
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
afterEach(async()=>{await act(async()=>{});});
function setup() {
  const store = configureStore({
    reducer: { projects: projectReducer, assistant: assistantReducer, compliance: complianceReducer,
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
  it('shows a dropped asset immediately while creation is pending and keeps existing assets editable',async()=>{
    let finish;canvasApi.addPlacement.mockImplementationOnce((projectId,row)=>new Promise(resolve=>{finish=()=>resolve({...row,Proj_ID:projectId,AsstP_ID:500});}));
    const store=setup(),{items,canvas}=await ready();
    fireEvent.drop(canvas,{clientX:300,clientY:200,dataTransfer:{getData:key=>key==='application/venflo-asset'?'1':''}});
    expect(screen.getByTestId('pending-placement')).toBeInTheDocument();
    await waitFor(()=>expect(canvasApi.addPlacement).toHaveBeenCalledOnce());
    fireEvent.click(items[0]);act(()=>canvas.focus());fireEvent.keyDown(canvas,{key:'ArrowRight'});
    expect(store.getState().projects.placements[14][0].AsstP_X).toBeCloseTo(1.1);
    await act(async()=>finish());expect(screen.queryByTestId('pending-placement')).toBeNull();
    expect(store.getState().projects.placements[14]).toHaveLength(3);
  });
  it('merges rapid asset moves and flushes their latest coordinates before a version checkpoint',async()=>{
    const store=setup(),{items,canvas}=await ready();fireEvent.click(items[0]);
    fireEvent.keyDown(canvas,{key:'ArrowRight'});fireEvent.keyDown(canvas,{key:'ArrowRight'});
    expect(store.getState().projects.placements[14][0].AsstP_X).toBeCloseTo(1.2);expect(canvasApi.updatePlacement).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));fireEvent.click(screen.getByRole('menuitem',{name:'Save Version'}));
    expect(await screen.findByRole('dialog',{name:'Save Version'})).toBeVisible();
    expect(canvasApi.updatePlacement).toHaveBeenCalledExactlyOnceWith(14,11,{AsstP_X:1.2});
  });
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
    fireEvent.click(screen.getByTestId('opening-hit-test-window'),{detail:2});
    expect(screen.getByLabelText(/^Width/)).toHaveValue(2);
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
    expect(store.getState().projects.placements[14].at(-1)).toMatchObject({ AsstP_X: 3.5, AsstP_Y: 1 });
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(2));
    await waitFor(() => expect(screen.getByTitle('Redo (Ctrl/Cmd+Shift+Z)')).toBeEnabled());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(store.getState().projects.placements[14]).toHaveLength(3));
  });

  it('puts the project actions in the project menu with one set of zoom controls', async () => {
    setup(); await ready();
    expect(screen.getAllByRole('button', { name: 'Zoom in', exact: true })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Zoom out', exact: true })).toHaveLength(1);
    expect(screen.queryByText(/MAIN HALL/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Test Hall — Layout Editor menu' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Save Version', 'Version History', 'Share Layout']);
    expect(screen.getByText('Auto-saved')).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Export Image' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Layers' })).toBeNull();
  });
  it('waits for structural saving before opening a version checkpoint',async()=>{
    setup();await ready();let finish;
    flushVenue.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Save Version'}));
    expect(flushVenue).toHaveBeenCalledOnce();expect(screen.queryByRole('dialog')).toBeNull();
    await act(async()=>finish(true));expect(await screen.findByRole('dialog',{name:'Save Version'})).toBeVisible();
  });
  it('does not create a checkpoint when structural validation or saving fails',async()=>{
    setup();await ready();flushVenue.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Save Version'}));
    await waitFor(()=>expect(flushVenue).toHaveBeenCalledOnce());expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('opens Version History from the project menu after flushing edits',async()=>{
    setup();await ready();
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Version History'}));
    expect(await screen.findByRole('dialog',{name:'Version History'})).toBeVisible();
  });
  it('opens Share Layout as a modal from the project menu',async()=>{
    setup();await ready();
    fireEvent.click(screen.getByRole('button',{name:'Test Hall — Layout Editor menu'}));
    fireEvent.click(screen.getByRole('menuitem',{name:'Share Layout'}));
    expect(await screen.findByRole('dialog',{name:'Share Layout'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Close Share Layout'}));
    await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Share Layout'})).toBeNull());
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
    expect(canvasApi.updatePlacement).not.toHaveBeenCalled();
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    expect(store.getState().projects.placements[14][0]).toMatchObject({ AsstP_Width: 2, AsstP_Height: 1, AsstP_Rotation: 0 });
    // Undo before the idle save removes the write altogether.
    await act(async()=>new Promise(resolve=>setTimeout(resolve,1100)));
    expect(canvasApi.updatePlacement).not.toHaveBeenCalled();
  });

  it('toggles placed-asset names from the toolbar', async () => {
    setup(); await ready();
    const toggle = screen.getByRole('button', { name: 'Asset names' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByTestId('asset-name')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('asset-name')).toHaveLength(2);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByTestId('asset-name')).toHaveLength(0);
  });

  it('does not show a loading screen when navigating to another section and returning to Layout Editor', async () => {
    const store = setup();
    await ready();
    expect(screen.queryByRole('progressbar', { name: 'Layout loading progress' })).toBeNull();

    const next = render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/planner/projects/14/editor']}>
          <Routes><Route path="/planner/projects/:id/editor" element={<LayoutEditor />} /></Routes>
        </MemoryRouter>
      </Provider>
    );

    expect(next.queryByRole('progressbar', { name: 'Layout loading progress' })).toBeNull();
    expect(next.getAllByTestId('asset').length).toBeGreaterThan(0);
  });

  it('switches between Browse and Place with AI within Asset tab showing only the active mode', async () => {
    setup();
    await ready();

    // Open the Asset tab
    fireEvent.click(screen.getByRole('button', { name: 'Asset', exact: true }));

    const browseTab = screen.getByRole('tab', { name: 'Browse' });
    const aiTab = screen.getByRole('tab', { name: /Place with AI/i });
    expect(browseTab).toBeInTheDocument();
    expect(aiTab).toBeInTheDocument();

    // Defaults to Browse mode at full height
    expect(browseTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByPlaceholderText(/Search furniture, structures/i)).toBeInTheDocument();
    expect(document.getElementById('asset-browse-view')).not.toHaveAttribute('hidden');
    expect(document.getElementById('asset-ai-view')).toHaveAttribute('hidden');

    // Switch to Place with AI mode
    fireEvent.click(aiTab);
    expect(aiTab).toHaveAttribute('aria-selected', 'true');
    expect(browseTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByTestId('place-with-ai-view')).toBeInTheDocument();
    expect(document.getElementById('asset-ai-view')).not.toHaveAttribute('hidden');
    expect(document.getElementById('asset-browse-view')).toHaveAttribute('hidden');
  });

  it('Auto-Arrange computes a preview without writing changes to the database and displays result panel', async () => {
    canvasApi.autoArrange.mockResolvedValueOnce({
      preview: true,
      proposal_id: 'aa-test-1',
      layout_fingerprint: 'fp-123',
      no_useful_changes: false,
      explanation: 'Resolved exit clearance conflict (1 asset adjusted with minimal movement).',
      placements: [
        { AsstP_ID: 11, Proj_ID: 14, Asset_ID: 1, AsstP_X: 1, AsstP_Y: 1, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 1', AsstP_Rotation: 0 },
        { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 6, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 2', AsstP_Rotation: 0 },
      ],
      diff: {
        moves: [{ id: 12, name: 'Table', label: 'Table 2', from: [5, 3], to: [6, 3], w: 2, h: 1 }],
        additions: [],
        removals: [],
      },
      stats: { moved: 1, unchanged: 1, unresolved: 0 },
      before_summary: { score: 75, status: 'warning', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'fail' }] },
      after_summary: { score: 100, status: 'pass', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'pass' }] },
      summary: { score: 100, status: 'pass', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'pass' }] },
      notes: { count: 2, moved: 1, unchanged: 1, unplaced: [], kept: ['Table 1'], unresolved: [], no_useful_changes: false, venue_issues: [] },
    });

    setup();
    await ready();

    const autoArrangeBtn = screen.getByRole('button', { name: /Auto-Arrange/i });
    expect(autoArrangeBtn).toHaveAttribute('title', 'Optimize asset spacing and resolve placement conflicts with minimal moves');

    await act(async () => {
      fireEvent.click(autoArrangeBtn);
    });

    // Check preview call
    expect(canvasApi.autoArrange).toHaveBeenCalledWith(14, expect.objectContaining({ preview: true }));

    // Preview panel is displayed
    const dialog = screen.getByRole('dialog', { name: 'Auto-Arrange Preview' });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/Resolved exit clearance conflict/i);
    expect(dialog).toHaveTextContent('Moved');
    expect(dialog).toHaveTextContent('1');
    expect(dialog).toHaveTextContent('Unchanged');
    expect(dialog).toHaveTextContent('Exit Clearance');

    // Canvas ghost overlay for proposed move is present
    expect(screen.getByTestId('auto-arrange-preview-move')).toBeInTheDocument();

    // Database writes were NOT performed
    expect(canvasApi.updatePlacement).not.toHaveBeenCalled();

    // Cancel dismisses preview
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });
    expect(screen.queryByRole('dialog', { name: 'Auto-Arrange Preview' })).not.toBeInTheDocument();
  });

  it('shows the timeout message when Auto-Arrange preview exceeds its limit', async () => {
    const message = 'Auto-Arrange exceeded its time limit. Try simplifying the layout.';
    canvasApi.autoArrange.mockRejectedValueOnce(Object.assign(new Error(message), { status: 504 }));
    setup();
    await ready();

    fireEvent.click(screen.getByRole('button', { name: 'Auto-Arrange' }));

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Auto-Arrange' })).toBeEnabled();
    expect(canvasApi.updatePlacement).not.toHaveBeenCalled();
  });

  it('Auto-Arrange shows a failed save on the preview instead of its projected checks', async () => {
    const preview = {
      preview: true,
      proposal_id: 'aa-test-3',
      layout_fingerprint: 'fp-789',
      no_useful_changes: false,
      explanation: 'Resolved exit clearance conflict (1 asset adjusted with minimal movement).',
      placements: [
        { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 6, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 2', AsstP_Rotation: 0 },
      ],
      diff: { moves: [{ id: 12, name: 'Table', label: 'Table 2', from: [5, 3], to: [6, 3], w: 2, h: 1 }] },
      stats: { moved: 1, unchanged: 0, unresolved: 0 },
      before_summary: { score: 75, status: 'warning', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'fail' }] },
      after_summary: { score: 100, status: 'pass', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'pass' }] },
      summary: { score: 100, status: 'pass', checks: [{ rule_id: 'fr3', rule_title: 'Exit Clearance', status: 'pass' }] },
      notes: { count: 1, moved: 1, unchanged: 0, unresolved: [], no_useful_changes: false },
    };
    canvasApi.autoArrange.mockResolvedValueOnce(preview);
    canvasApi.autoArrange.mockRejectedValueOnce(Object.assign(new Error('Could not write placements.'), { status: 500 }));

    const store = setup();
    await ready();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Auto-Arrange/i })); });

    const dialog = screen.getByRole('dialog', { name: 'Auto-Arrange Preview' });
    expect(dialog).toHaveTextContent(/Exit Clearance/);
    expect(dialog).toHaveTextContent(/pass/);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Apply Changes/i })); });

    // The save never happened: the panel must say so and must not keep
    // advertising the projected clearance improvement.
    const failed = screen.getByRole('dialog', { name: 'Auto-Arrange Preview' });
    expect(failed).toHaveTextContent(/Not saved — the layout is unchanged/);
    expect(failed).toHaveTextContent(/Could not write placements/);
    expect(failed).toHaveTextContent(/Checks — not applied/);
    expect(failed).not.toHaveTextContent(/→/);
    expect(failed).not.toHaveTextContent(/pass/);
    // And verification of what is actually stored stays reachable, without
    // falsely showing a "Layout Changed" warning on a non-409 save error.
    expect(screen.getByRole('button', { name: /Verify saved layout/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Apply/i })).toBeInTheDocument();
    expect(failed).not.toHaveTextContent(/Layout Changed/i);
    expect(store.getState().projects.error).toMatch(/Could not write placements/);
  });

  it('Auto-Arrange applies proposed layout with reliable undo', async () => {
    canvasApi.autoArrange.mockResolvedValueOnce({
      preview: true,
      proposal_id: 'aa-test-2',
      layout_fingerprint: 'fp-456',
      no_useful_changes: false,
      explanation: 'Resolved placement conflicts (1 move).',
      placements: [
        { AsstP_ID: 11, Proj_ID: 14, Asset_ID: 1, AsstP_X: 1, AsstP_Y: 1, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 1', AsstP_Rotation: 0 },
        { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 6, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 2', AsstP_Rotation: 0 },
      ],
      diff: {
        moves: [{ id: 12, name: 'Table', label: 'Table 2', from: [5, 3], to: [6, 3], w: 2, h: 1 }],
      },
      stats: { moved: 1, unchanged: 1, unresolved: 0 },
      summary: { score: 100, status: 'pass', checks: [] },
      notes: { count: 2, moved: 1, unchanged: 1, unresolved: [], no_useful_changes: false },
    });

    // Mock apply response
    canvasApi.autoArrange.mockResolvedValueOnce({
      applied: true,
      placements: [
        { AsstP_ID: 11, Proj_ID: 14, Asset_ID: 1, AsstP_X: 1, AsstP_Y: 1, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 1', AsstP_Rotation: 0 },
        { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 6, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 2', AsstP_Rotation: 0 },
      ],
      summary: { score: 100, status: 'pass', checks: [] },
      notes: { count: 2, moved: 1, unchanged: 1, unresolved: [], no_useful_changes: false },
    });

    const store = setup();
    await ready();

    const autoArrangeBtn = screen.getByRole('button', { name: /Auto-Arrange/i });
    await act(async () => {
      fireEvent.click(autoArrangeBtn);
    });

    // Click Apply Changes
    const applyBtn = screen.getByRole('button', { name: /Apply Changes/i });
    await act(async () => {
      fireEvent.click(applyBtn);
    });

    expect(canvasApi.autoArrange).toHaveBeenCalledWith(14, expect.objectContaining({
      apply: true,
      body: expect.objectContaining({ layout_fingerprint: 'fp-456' }),
    }));

    // Toast with Undo Auto-Arrange and Verify saved layout appears
    const undoBtn = screen.getByRole('button', { name: /Undo Auto-Arrange/i });
    expect(undoBtn).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Verify saved layout/i })).toBeInTheDocument();

    // Click Undo Auto-Arrange
    await act(async () => {
      fireEvent.click(undoBtn);
    });

    // Verify placement was reverted to [5, 3] in Redux store immediately
    expect(store.getState().projects.placements[14].find((p) => p.AsstP_ID === 12)).toMatchObject({
      AsstP_X: 5,
      AsstP_Y: 3,
    });

    // Wait for debounced autosave flush
    await act(async () => new Promise((resolve) => setTimeout(resolve, 1100)));
    expect(canvasApi.updatePlacement).toHaveBeenCalledWith(14, 12, expect.objectContaining({ AsstP_X: 5 }));
  });

  it('Auto-Arrange detects stale preview when layout changes before applying', async () => {
    canvasApi.autoArrange.mockResolvedValueOnce({
      preview: true,
      proposal_id: 'aa-test-3',
      layout_fingerprint: 'fp-stale',
      no_useful_changes: false,
      explanation: 'Proposed moves.',
      placements: [
        { AsstP_ID: 11, Proj_ID: 14, Asset_ID: 1, AsstP_X: 1, AsstP_Y: 1, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 1' },
        { AsstP_ID: 12, Proj_ID: 14, Asset_ID: 1, AsstP_X: 6, AsstP_Y: 3, AsstP_Width: 2, AsstP_Height: 1, AsstP_Label: 'Table 2' },
      ],
      diff: { moves: [{ id: 12, name: 'Table', from: [5, 3], to: [6, 3], w: 2, h: 1 }] },
      stats: { moved: 1, unchanged: 1, unresolved: 0 },
      summary: { score: 100, checks: [] },
      notes: { moved: 1, unchanged: 1 },
    });

    setup();
    const { items } = await ready();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Auto-Arrange/i }));
    });

    expect(screen.getByRole('dialog', { name: 'Auto-Arrange Preview' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Apply Changes/i })).toBeInTheDocument();

    // User selects an asset and resizes/transforms it
    fireEvent.click(items[0]);
    const resizeBtn = screen.getByTestId('resize-selection');
    await act(async () => {
      fireEvent.click(resizeBtn);
    });

    // Preview should now warn of layout change and offer Regenerate
    expect(screen.getByText(/Layout Changed/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Regenerate Preview/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Apply Changes/i })).not.toBeInTheDocument();
  });
});

describe('asset dimension and coordinate locks', () => {
  it('locks and unlocks asset dimensions via the Lock asset dimension checkbox', async () => {
    setup();
    const { items } = await ready();

    fireEvent.click(items[0]);
    const dimCheckbox = screen.getByRole('checkbox', { name: /Lock asset dimension/i });
    expect(dimCheckbox).not.toBeChecked();
    expect(screen.getByTestId('resize-selection')).toHaveAttribute('data-resize-enabled', 'true');

    const spinbuttons = screen.getAllByRole('spinbutton');
    // Order: Width (0), Height (1), X (2), Y (3)
    expect(spinbuttons[0]).not.toBeDisabled();
    expect(spinbuttons[1]).not.toBeDisabled();

    fireEvent.click(dimCheckbox);
    expect(dimCheckbox).toBeChecked();
    expect(screen.getByTestId('resize-selection')).toHaveAttribute('data-resize-enabled', 'false');
    expect(spinbuttons[0]).toBeDisabled();
    expect(spinbuttons[1]).toBeDisabled();

    fireEvent.click(dimCheckbox);
    expect(dimCheckbox).not.toBeChecked();
    expect(screen.getByTestId('resize-selection')).toHaveAttribute('data-resize-enabled', 'true');
    expect(spinbuttons[0]).not.toBeDisabled();
    expect(spinbuttons[1]).not.toBeDisabled();
  });

  it('locks asset coordinates so X/Y inputs and arrow-key moves are disabled', async () => {
    const store = setup();
    const { items, canvas } = await ready();

    fireEvent.click(items[0]);
    const posCheckbox = screen.getByRole('checkbox', { name: /Lock asset coordinates/i });
    expect(posCheckbox).not.toBeChecked();

    const spinbuttons = screen.getAllByRole('spinbutton');
    expect(spinbuttons[2]).not.toBeDisabled();
    expect(spinbuttons[3]).not.toBeDisabled();

    // Lock coordinates
    fireEvent.click(posCheckbox);
    expect(posCheckbox).toBeChecked();
    expect(spinbuttons[2]).toBeDisabled();
    expect(spinbuttons[3]).toBeDisabled();

    // Arrow key should not move locked asset
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    expect(store.getState().projects.placements[14][0].AsstP_X).toBe(1);

    // Unlock and verify arrow key moves again
    fireEvent.click(posCheckbox);
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    expect(store.getState().projects.placements[14][0].AsstP_X).toBeCloseTo(1.1);
  });
});
