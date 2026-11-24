import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ShareBrief from './ShareBrief';
import { shareApi } from '../../api/endpoints';

vi.mock('react-router-dom', () => ({
  useParams: () => ({ id: '5' }),
  Link: ({ children, ...props }) => <a {...props}>{children}</a>,
}));

vi.mock('react-redux', () => ({
  useSelector: () => ({
    projects: [{ Proj_ID: 5, Proj_Name: 'Expo', Proj_VenueName: 'Grand Hall', Proj_LastCheckedAt: '2026-10-01T00:00:00Z' }],
  }),
}));

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') },
}));

vi.mock('./poster', () => ({
  renderEntrancePoster: vi.fn().mockResolvedValue('data:image/png;base64,poster'),
}));

vi.mock('../../api/endpoints', () => ({
  shareApi: {
    list: vi.fn(), create: vi.fn(), updatePasscode: vi.fn(), revoke: vi.fn(),
    meta: vi.fn(), brief: vi.fn(),
  },
}));

const link = {
  Shrlk_ID: 7, Proj_ID: 5, Shrlk_Token: 'tok-1', Shrlk_IsActive: true,
  Shrlk_CreatedAt: '2026-10-06T00:00:00Z', has_passcode: true, share_path: '/r/tok-1',
};

describe('ShareBrief', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue() } });
  });

  it('shows the passcode once after publishing', async () => {
    shareApi.list.mockResolvedValue([]);
    shareApi.create.mockResolvedValue({ ...link, share_path: '/r/new' });
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Passcode'), { target: { value: '2468' } });
    fireEvent.click(screen.getByRole('button', { name: /publish layout link/i }));

    expect(await screen.findByText(/shown once/i)).toBeInTheDocument();
    expect(screen.getByText('2468')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /copy passcode/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('2468');
  });

  it('changes the passcode without changing the link', async () => {
    shareApi.list.mockResolvedValue([link]);
    shareApi.brief.mockResolvedValue({
      occupancy: { expected: 10, code_maximum: 100, over_capacity: false },
      exits: [], evacuation: { has_simulation: false }, compliance: { unresolved_total: 0, unresolved_critical: 0 },
    });
    shareApi.updatePasscode.mockResolvedValue({ ...link, has_passcode: true });
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('button', { name: /change passcode/i }));
    fireEvent.change(screen.getByLabelText('Passcode'), { target: { value: '9753' } });
    fireEvent.click(screen.getByRole('button', { name: /update passcode/i }));

    await waitFor(() => expect(shareApi.updatePasscode).toHaveBeenCalledWith('5', 7, '9753'));
    expect(await screen.findByText('9753')).toBeInTheDocument();
    expect(screen.getByDisplayValue(/\/r\/tok-1$/)).toBeInTheDocument();
  });

  it('revokes after an explicit confirm', async () => {
    shareApi.list.mockResolvedValue([link]);
    shareApi.brief.mockResolvedValue({
      occupancy: { expected: 10, code_maximum: 100, over_capacity: false },
      exits: [], evacuation: { has_simulation: false }, compliance: { unresolved_total: 0, unresolved_critical: 0 },
    });
    shareApi.revoke.mockResolvedValue(null);
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('button', { name: /^revoke$/i }));
    fireEvent.click(screen.getByRole('button', { name: /revoke the link/i }));

    await waitFor(() => expect(shareApi.revoke).toHaveBeenCalledWith('5', 7));
  });

  it('strips non-numeric letters from passcode input', async () => {
    shareApi.list.mockResolvedValue([]);
    render(<ShareBrief />);

    fireEvent.click(await screen.findByRole('checkbox'));
    const input = screen.getByLabelText('Passcode');
    fireEvent.change(input, { target: { value: 'ab12cd34!' } });
    expect(input).toHaveValue('1234');
  });
});
