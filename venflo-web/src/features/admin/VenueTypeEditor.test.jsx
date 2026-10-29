import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import VenueTypeEditor from './VenueTypeEditor';

function renderEditor(props = {}) {
  return render(
    <VenueTypeEditor
      venueType={null}
      onCancel={vi.fn()}
      onSubmit={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />
  );
}

function fillValidRoom() {
  fireEvent.change(screen.getByPlaceholderText(/Convention Hall/i), { target: { value: 'Conference Hall' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 24/i), { target: { value: '24' } });
  fireEvent.change(screen.getByPlaceholderText(/e\.g\. 18/i), { target: { value: '18' } });
}

describe('VenueTypeEditor — validation', () => {
  it('blocks saving until name and positive dimensions are given', () => {
    renderEditor();

    const submit = screen.getByRole('button', { name: /create venue type/i });
    expect(submit).toBeDisabled();
    expect(screen.getByText(/give the template a name/i)).toBeInTheDocument();
    expect(screen.getByText(/positive width in metres/i)).toBeInTheDocument();

    fillValidRoom();
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeEnabled();
  });

  it('rejects a non-positive dimension', () => {
    renderEditor();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 24/i), { target: { value: '0' } });
    expect(screen.getByText(/positive width in metres/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
  });

  it('rejects a fractional maximum capacity', () => {
    renderEditor();
    fillValidRoom();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '12.5' } });
    expect(screen.getByText(/positive whole number/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeDisabled();
  });
});

describe('VenueTypeEditor — payload', () => {
  it('submits dimensions, shape, capacity and structural data', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 300/i), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.Vntyp_Name).toBe('Conference Hall');
    expect(payload.Vntyp_Dimensions).toEqual({ width: 24, height: 18 });
    expect(payload.Vntyp_MaxCapacity).toBe(300);
    expect(payload.Vntyp_Shape).toBe('rectangular');
    expect(payload.Vntyp_StructuralData.format).toBe(2);
    expect(payload.Vntyp_StructuralData.boundary).toEqual({ kind: 'rectangular' });
    expect(payload.Vntyp_StructuralData.doors).toHaveLength(1);
    expect(payload.Vntyp_StructuralData.doors[0].wall).toBe('bottom');
    expect(payload.Vntyp_StructuralData.doors[0]).toMatchObject({ hinge: 'left', swing: 'inward' });
  });

  it('fills in orientation when editing a legacy door without hinge or swing', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({
      onSubmit,
      venueType: {
        VenuT_ID: 4,
        VenuT_Name: 'Main Hall',
        VenuT_Shape: 'rectangular',
        VenuT_Dimensions: { width: 20, height: 10 },
        VenuT_StructuralData: {
          boundary: { kind: 'rectangular' },
          doors: [{ id: 'd1', wall: 'top', position: 7, width: 1.2, type: 'entrance' }],
          windows: [],
          columns: [],
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors[0])
      .toMatchObject({ wall: 'top', hinge: 'left', swing: 'inward' });
  });

  it('saves the hinge and swing selected for a template door', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();
    fireEvent.click(screen.getByRole('button', { name: /\+ add door/i }));

    fireEvent.change(screen.getByText('Hinge').closest('label').querySelector('select'), {
      target: { value: 'right' },
    });
    fireEvent.change(screen.getByText('Swing').closest('label').querySelector('select'), {
      target: { value: 'outward' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.doors[0])
      .toMatchObject({ hinge: 'right', swing: 'outward' });
  });

  it('switching to irregular stores a polygon boundary', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEditor({ onSubmit });
    fillValidRoom();

    fireEvent.click(screen.getByRole('button', { name: /irregular/i }));
    expect(screen.getByText(/boundary points/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.Vntyp_Shape).toBe('irregular');
    expect(payload.Vntyp_StructuralData.boundary.kind).toBe('polygon');
    expect(payload.Vntyp_StructuralData.boundary.points).toHaveLength(4);
  });

  it('loads an existing template without losing any field', () => {
    const venueType = {
      VenuT_ID: 3,
      VenuT_Name: 'Exhibition Hall',
      VenuT_Shape: 'irregular',
      VenuT_MaxCapacity: 600,
      VenuT_Dimensions: { width: 30, height: 20 },
      VenuT_StructuralData: {
        boundary: { kind: 'polygon', points: [[0, 0], [30, 0], [30, 20], [0, 20]] },
        doors: [{ id: 'd1', edge: 2, position: 10, width: 1.2, type: 'entrance' }],
        windows: [],
        columns: [{ id: 'c1', x: 5, y: 5, width: 0.6, height: 0.6 }],
      },
    };
    renderEditor({ venueType });

    expect(screen.getByDisplayValue('Exhibition Hall')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/e\.g\. 24/i)).toHaveValue(30);
    expect(screen.getByPlaceholderText(/e\.g\. 18/i)).toHaveValue(20);
    expect(screen.getByPlaceholderText(/e\.g\. 300/i)).toHaveValue(600);
    expect(screen.getByText('d1')).toBeInTheDocument();
    expect(screen.getByText('c1')).toBeInTheDocument();
    expect(screen.getByText(/boundary points/i)).toBeInTheDocument();
  });
});

describe('VenueTypeEditor — API failure', () => {
  it('keeps the editor open and shows the server message', async () => {
    const onSubmit = vi.fn().mockRejectedValue('Width must be a positive number of metres.');
    renderEditor({ onSubmit });
    fillValidRoom();

    fireEvent.click(screen.getByRole('button', { name: /create venue type/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/width must be a positive number/i);
    expect(screen.getByRole('button', { name: /create venue type/i })).toBeEnabled();
  });
});

describe('MICE venue structure editing',()=>{
  it('saves an L-shaped outline, circular column and partition opening',async()=>{
    const onSubmit=vi.fn().mockResolvedValue(undefined);
    renderEditor({onSubmit});fillValidRoom();
    fireEvent.click(screen.getByRole('button',{name:'L-shape'}));
    fireEvent.click(screen.getByRole('button',{name:/add column/i}));
    fireEvent.change(screen.getByText('Column shape').querySelector('select'),{target:{value:'circle'}});
    fireEvent.click(screen.getByRole('button',{name:/add partition/i}));
    fireEvent.click(screen.getByRole('button',{name:/add opening/i}));
    fireEvent.click(screen.getByRole('button',{name:'Create venue type'}));
    await waitFor(()=>expect(onSubmit).toHaveBeenCalledOnce());
    const structure=onSubmit.mock.calls[0][0].Vntyp_StructuralData;
    expect(structure.boundary.points).toHaveLength(6);
    expect(new Set(structure.boundary.edge_ids).size).toBe(6);
    expect(structure.columns[0]).toMatchObject({shape:'circle',width:.6,height:.6});
    expect(structure.partitions[0].openings[0].width).toBe(.9);
  });
  it('supports precise keyboard corner edits and local undo',()=>{
    renderEditor();fillValidRoom();fireEvent.click(screen.getByRole('button',{name:'L-shape'}));
    expect(screen.getByLabelText('Point 4 x')).toHaveValue(12);
    fireEvent.keyDown(screen.getByRole('button',{name:'Move corner 4'}),{key:'ArrowLeft'});
    expect(screen.getByLabelText('Point 4 x')).toHaveValue(11.9);
    fireEvent.click(screen.getByRole('button',{name:'Undo structure edit'}));
    expect(screen.getByLabelText('Point 4 x')).toHaveValue(12);
  });
  it('edits a project copy through the same structural controls',async()=>{
    const onSubmit=vi.fn().mockResolvedValue(undefined);
    renderEditor({projectMode:true,onSubmit,venueType:{VenuT_Name:'Project',VenuT_Dimensions:{width:24,height:18},VenuT_StructuralData:{}}});
    expect(screen.queryByPlaceholderText(/Convention Hall/i)).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'T-shape'}));
    fireEvent.click(screen.getByRole('button',{name:'Save venue structure'}));
    await waitFor(()=>expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0][0].Vntyp_StructuralData.boundary.points).toHaveLength(8);
  });
});
