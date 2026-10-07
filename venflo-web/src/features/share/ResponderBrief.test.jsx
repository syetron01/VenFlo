import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ResponderBrief from './ResponderBrief';
import { shareApi } from '../../api/endpoints';

vi.mock('react-router-dom', () => ({
  useParams: () => ({ token: 'tok-1' }),
}));

vi.mock('react-konva', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { Stage: Stub, Layer: Stub, Group: Stub, Rect: Stub, Line: Stub, Circle: Stub, Path: Stub, Text: Stub };
});

vi.mock('../../api/endpoints', () => ({
  shareApi: { meta: vi.fn(), brief: vi.fn() },
}));

const brief = {
  venue: { venue_name: 'Grand Hall', project_name: 'Expo', width_m: 20, height_m: 15,
           floor_area_sqm: 300, event_date: null },
  occupancy: { expected: 100, code_maximum: 200, over_capacity: false },
  exits: [],
  exit_count: 0,
  evacuation: { has_simulation: false, note: 'No evacuation simulation was run when this layout was published.' },
  compliance: { safety_score: 90, last_checked_at: null, unresolved_total: 0, unresolved_critical: 0, violations: [] },
  layout: { placements: [], windows: [], doors: [], columns: [] },
  egress_route: { from: [2, 2], to: [18, 13], path: [[2, 2], [18, 13]], distance: 15, max_allowed: 30 },
  density: null,
  legend: { exits: 0, tables: 1, seats: 6, items: 3 },
  exit_width_min_m: 0.91,
  generated_at: '2026-10-06T00:00:00Z',
};

describe('ResponderBrief', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the passcode gate when the link is protected', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    render(<ResponderBrief />);
    expect(await screen.findByText(/enter the venue passcode/i)).toBeInTheDocument();
  });

  it('reports a wrong passcode without signing anyone out', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    shareApi.brief.mockRejectedValue(new Error('Incorrect passcode.'));
    render(<ResponderBrief />);
    fireEvent.change(await screen.findByLabelText(/passcode/i), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /open the layout/i }));
    expect(await screen.findByText(/incorrect passcode/i)).toBeInTheDocument();
  });

  it('renders the layout after a correct passcode', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: true });
    shareApi.brief.mockResolvedValue(brief);
    render(<ResponderBrief />);
    fireEvent.change(await screen.findByLabelText(/passcode/i), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: /open the layout/i }));
    expect(await screen.findByText('Grand Hall')).toBeInTheDocument();
  });

  it('shows the layer toggles and legend counts', async () => {
    shareApi.meta.mockResolvedValue({ requires_passcode: false });
    shareApi.brief.mockResolvedValue({
      ...brief,
      exits: [{ id: 'd1', wall: 'bottom', type: 'exit', x: 10, y: 15, width_m: 1.2, meets_min_width: true }],
      exit_count: 1,
      compliance: { ...brief.compliance, last_checked_at: '2026-10-01T00:00:00Z' },
      legend: { exits: 1, tables: 1, seats: 6, items: 3 },
    });
    render(<ResponderBrief />);

    expect(await screen.findByText('Seats')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /path to exit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /obstacle outlines/i })).toBeInTheDocument();
    expect(screen.getByText(/code minimum/i)).toBeInTheDocument();
    expect(screen.getByText('Crowd flow')).toBeInTheDocument();
  });

  it('shows the not-live gate for an unknown token', async () => {
    shareApi.meta.mockRejectedValue(new Error('This link is not valid or has been revoked.'));
    render(<ResponderBrief />);
    expect(await screen.findByText(/this link is not live/i)).toBeInTheDocument();
  });
});
