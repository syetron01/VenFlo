import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import LayoutAssistant from '../planner/LayoutAssistant';
import AssetPlacementChat from './AssetPlacementChat';
import projectReducer, { assistantChatAsync, assistantUndoAsync } from '../../store/projectSlice';
import assistantReducer, { setFocus, setPickMode } from '../../store/assistantSlice';
import { assistantApi } from '../../api/endpoints';
import { clearAllEditorCaches, getCachedAiConversation, setCachedAiConversation } from './editorCache';

vi.mock('../../api/endpoints', () => ({
  assistantApi: {
    context: vi.fn(),
    chat: vi.fn(),
    undo: vi.fn(),
  },
}));

function renderAssistant(props = {}, initialStoreState = {}) {
  const store = configureStore({
    reducer: {
      projects: projectReducer,
      assistant: assistantReducer,
    },
    preloadedState: initialStoreState,
  });

  const utils = render(
    <Provider store={store}>
      <MemoryRouter>
        <LayoutAssistant
          projectId={14}
          suggestions={['Add 4 tables near the stage', 'Move buffet to the west wall', 'How many people fit?']}
          aiParsing={true}
          roomDefined={true}
          locked={false}
          {...props}
        />
      </MemoryRouter>
    </Provider>
  );

  return { ...utils, store };
}

describe('AssetPlacementChat & LayoutAssistant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAllEditorCaches();
    assistantApi.context.mockResolvedValue({
      suggestions: ['Add 4 tables near the stage', 'Move buffet to west wall', 'How many guests fit?'],
      ai_parsing: true,
      room_defined: true,
    });
  });

  it('renders concise empty state with up to 3 example prompts and populates composer on click without sending', async () => {
    const { store } = renderAssistant();

    // Verify concise empty state
    expect(screen.getByText(/Describe what you want to add, move, or adjust/i)).toBeInTheDocument();
    expect(screen.getByText('Suggested Prompts')).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: /tables|buffet|fit/i });
    expect(buttons.length).toBeLessThanOrEqual(3);

    // Clicking an example prompt should populate composer textarea for review, NOT send
    fireEvent.click(buttons[0]);

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    expect(textarea.value).toBe('Add 4 tables near the stage');
    expect(assistantApi.chat).not.toHaveBeenCalled();
  });

  it('point picker button sits beside composer with clear target coordinates and cancel', async () => {
    const onClearFocus = vi.fn();
    const { store } = renderAssistant({ focus: [12.5, 8.2], onClearFocus });

    // Target display is visible with coordinates
    expect(screen.getByText(/Target: 12.5 m, 8.2 m/i)).toBeInTheDocument();

    // Cancellation button is clear
    const clearBtn = screen.getByRole('button', { name: /clear target coordinates/i });
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);
    expect(onClearFocus).toHaveBeenCalled();

    // Armed crosshair disarms on Esc
    act(() => {
      store.dispatch(setPickMode(true));
    });
    expect(store.getState().assistant.pickMode).toBe(true);

    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(store.getState().assistant.pickMode).toBe(false);
  });

  it('provides a preview step for layout-changing requests with additions, moves, removals, compliance impact, and Apply/Adjust/Cancel', async () => {
    const onPreview = vi.fn();
    const onAiApplied = vi.fn();

    // Mock preview response
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'Proposed adding 4 tables. Expected compliance 85%.',
      changed: true,
      preview: true,
      detail: ['Round Table: x=4.0, y=5.0'],
      understood_by: 'gemini',
      summary: { score: 85, checks: [{ title: 'Aisle Clearance', status: 'pass' }] },
      before_summary: { score: 75, checks: [] },
      failing_checks: [],
      diff: {
        additions: [{ id: 101, name: 'Round Table', x: 4, y: 5, w: 1.5, h: 1.5 }],
        moves: [],
        removals: [],
      },
      placements: [{ AsstP_ID: 101, AsstP_X: 4, AsstP_Y: 5 }],
      partial: false,
      unsupported: false,
      undo: [{ kind: 'remove_placement', placement_id: 101 }],
    });

    const { store } = renderAssistant({ onPreview, onAiApplied, currentLayoutRevision: 1 });

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'add 4 tables' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    // Expect preview chat call
    await waitFor(() => {
      expect(assistantApi.chat).toHaveBeenCalledWith(14, expect.objectContaining({
        message: 'add 4 tables',
        preview: true,
      }));
    });

    // Preview card is rendered
    await screen.findByText("Here's what I can change");
    expect(screen.getByText('+1 to add')).toBeInTheDocument();
    expect(screen.getByText('85%')).toBeInTheDocument();
    expect(screen.getByText(/All checked rules pass/i)).toBeInTheDocument();
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({
      diff: expect.objectContaining({ additions: expect.any(Array) }),
    }));

    // Action buttons are present
    const applyBtn = screen.getByRole('button', { name: 'Apply' });
    const adjustBtn = screen.getByRole('button', { name: 'Adjust' });
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    expect(applyBtn).toBeInTheDocument();
    expect(adjustBtn).toBeInTheDocument();
    expect(cancelBtn).toBeInTheDocument();

    // Test Apply
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'Added 4 tables near the stage. Compliance is 85%.',
      changed: true,
      preview: false,
      detail: ['Round Table: x=4.0, y=5.0'],
      understood_by: 'gemini',
      summary: { score: 85 },
      failing_checks: [],
      placements: [{ AsstP_ID: 101, AsstP_X: 4, AsstP_Y: 5 }],
      undo: [{ kind: 'remove_placement', placement_id: 101 }],
    });

    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(assistantApi.chat).toHaveBeenCalledWith(14, expect.objectContaining({
        message: 'add 4 tables',
        preview: false,
        history: [],
        previous: null,
      }));
    });

    await screen.findByText(/85% compliant/i);
    expect(onAiApplied).toHaveBeenCalledWith(expect.objectContaining({
      appliedRevision: 2,
      undo: expect.any(Array),
    }));
  });

  it('answers read-only questions directly without showing preview step', async () => {
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'This 20 x 15 m room has an occupant load limit of 214 guests under RA 9514.',
      changed: false,
      preview: false,
      understood_by: 'gemini',
      detail: [],
    });

    renderAssistant();

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'how many people fit?' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await screen.findByText(/occupant load limit of 214 guests/i);

    // No Apply or Cancel button should be present
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('shows an accessible thinking state while a reply is pending', async () => {
    assistantApi.chat.mockImplementation(() => new Promise(() => {}));
    renderAssistant();

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'place some assets for an event' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Thinking through your request…');
    expect(status.querySelectorAll('[aria-hidden="true"] span')).toHaveLength(3);
  });

  it('passes a clarification intent into the next conversational turn', async () => {
    const pendingIntent = { action: 'add', asset: null, location: { kind: 'anywhere' } };
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'What should I start with: seating, a stage, registration, or booths?',
      changed: false,
      intent: pendingIntent,
      placements: [],
    });
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'I can add 4 round tables.',
      changed: false,
      intent: { ...pendingIntent, asset: 'Round Table (6-seater)', count: 4 },
      placements: [],
    });
    renderAssistant();

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'place some assets for an event' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    await screen.findByText(/What should I start with/i);

    fireEvent.change(textarea, { target: { value: '4 round tables' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    await waitFor(() => {
      expect(assistantApi.chat).toHaveBeenLastCalledWith(14, expect.objectContaining({
        message: '4 round tables',
        previous: pendingIntent,
      }));
    });
  });

  it('cancels preview on Cancel click and leaves layout unchanged', async () => {
    const onPreview = vi.fn();
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'Proposed moving 1 table.',
      changed: true,
      preview: true,
      summary: { score: 70 },
      diff: { additions: [], moves: [{ id: 1, from: [1, 1], to: [2, 2] }], removals: [] },
      placements: [],
      undo: [],
    });

    renderAssistant({ onPreview });

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'move table' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await screen.findByRole('button', { name: 'Cancel' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await screen.findByText(/Preview cancelled — layout was not modified/i);
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('adjust button populates composer and clears preview', async () => {
    assistantApi.chat.mockResolvedValueOnce({
      reply: 'Proposed adding 2 tables.',
      changed: true,
      preview: true,
      summary: { score: 90 },
      diff: { additions: [{ id: 1 }], moves: [], removals: [] },
      placements: [],
      undo: [],
    });

    renderAssistant();

    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'add 2 tables' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await screen.findByRole('button', { name: 'Adjust' });
    fireEvent.click(screen.getByRole('button', { name: 'Adjust' }));

    expect(textarea.value).toBe('add 2 tables');
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it('safe revision check enables inline undo only when layout has not been superseded', async () => {
    const initialConv = {
      messages: [
        {
          id: 'a1',
          role: 'assistant',
          text: 'Added 4 tables.',
          score: 85,
          undo: [{ kind: 'remove_placement', placement_id: 101 }],
          undone: false,
          appliedRevision: 1,
        },
      ],
    };
    setCachedAiConversation(14, initialConv);

    // Render with currentLayoutRevision === 1 (matches appliedRevision)
    const { unmount } = renderAssistant({ currentLayoutRevision: 1 });

    const undoBtn = screen.getByRole('button', { name: /Undo/i });
    expect(undoBtn).toBeInTheDocument();
    expect(undoBtn).not.toBeDisabled();

    unmount();

    // Render with currentLayoutRevision === 2 (superseded by manual or later AI edit)
    renderAssistant({ currentLayoutRevision: 2 });

    expect(screen.queryByRole('button', { name: /^Undo$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Undo \(superseded\)/i)).toBeInTheDocument();
  });

  it('persists conversation per project across unmount and remount', () => {
    const initialConv = {
      messages: [
        { id: 'u1', role: 'user', text: 'Hello assistant' },
        { id: 'a1', role: 'assistant', text: 'Hello planner' },
      ],
    };
    setCachedAiConversation(14, initialConv);

    const { unmount } = renderAssistant();
    expect(screen.getByText('Hello assistant')).toBeInTheDocument();
    expect(screen.getByText('Hello planner')).toBeInTheDocument();

    unmount();

    // Remount
    renderAssistant();
    expect(screen.getByText('Hello assistant')).toBeInTheDocument();
    expect(screen.getByText('Hello planner')).toBeInTheDocument();
  });

  it('supports conversational event planning: greeting -> broad request -> board meeting details -> count -> preview -> chat approval', async () => {
    const onPreview = vi.fn();
    const onAiApplied = vi.fn();

    assistantApi.chat
      .mockResolvedValueOnce({
        reply: 'Hi! What are you planning for the venue?',
        changed: false,
        preview: false,
        committed: false,
      })
      .mockResolvedValueOnce({
        reply: 'Sure. What kind of event are you setting up?',
        changed: false,
        preview: false,
        committed: false,
      })
      .mockResolvedValueOnce({
        reply: 'Got it—a board meeting. How many officials need seats? I’ll use that to draft a layout for you to review.',
        changed: false,
        preview: false,
        committed: false,
      })
      .mockResolvedValueOnce({
        reply: 'I’ve drafted seating for 12 using the available meeting furniture.',
        changed: true,
        preview: true,
        committed: false,
        proposal_id: 'prop-12',
        layout_fingerprint: 'fp-initial',
        summary: { score: 92 },
        failing_checks: [],
        diff: {
          additions: [
            { id: 201, name: 'Rectangular Table (8-seater)', x: 5, y: 5, w: 2.4, h: 0.9 },
            { id: 202, name: 'Rectangular Table (8-seater)', x: 9, y: 5, w: 2.4, h: 0.9 },
          ],
          moves: [],
          removals: [],
        },
        placements: [
          { AsstP_ID: 201, AsstP_X: 5, AsstP_Y: 5, AsstP_Width: 2.4, AsstP_Height: 0.9 },
          { AsstP_ID: 202, AsstP_X: 9, AsstP_Y: 5, AsstP_Width: 2.4, AsstP_Height: 0.9 },
        ],
        undo: [
          { kind: 'remove_placement', placement_id: 201 },
          { kind: 'remove_placement', placement_id: 202 },
        ],
      })
      .mockResolvedValueOnce({
        reply: 'Done. I’ve added the approved arrangement to the layout.',
        changed: true,
        preview: false,
        committed: true,
        summary: { score: 92 },
        failing_checks: [],
        placements: [
          { AsstP_ID: 201, AsstP_X: 5, AsstP_Y: 5, AsstP_Width: 2.4, AsstP_Height: 0.9 },
          { AsstP_ID: 202, AsstP_X: 9, AsstP_Y: 5, AsstP_Width: 2.4, AsstP_Height: 0.9 },
        ],
        undo: [
          { kind: 'remove_placement', placement_id: 201 },
          { kind: 'remove_placement', placement_id: 202 },
        ],
      });

    renderAssistant({ onPreview, onAiApplied, currentLayoutRevision: 1 });
    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);

    const sendTurn = (text) => {
      fireEvent.change(textarea, { target: { value: text } });
      fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    };

    sendTurn('Hello');
    await screen.findByText('Hi! What are you planning for the venue?');

    sendTurn('Add some assets.');
    await screen.findByText('Sure. What kind of event are you setting up?');

    sendTurn('A board meeting with multiple officials.');
    await screen.findByText(/Got it—a board meeting\. How many officials need seats\?/i);

    sendTurn('12.');
    await screen.findByText(/I’ve drafted seating for 12 using the available meeting furniture\./i);
    expect(screen.getByText('Preview layout')).toBeInTheDocument();
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({
      diff: expect.objectContaining({ additions: expect.any(Array) }),
    }));
    // No layout change committed before approval
    expect(onAiApplied).not.toHaveBeenCalled();

    // Approve via chat
    sendTurn('Looks good, apply it.');
    await screen.findByText(/Done\. I’ve added the approved arrangement to the layout\./i);
    expect(onAiApplied).toHaveBeenCalledTimes(1);
  });

  it('regenerates preview instead of overwriting when applying a stale proposal', async () => {
    const onPreview = vi.fn();
    const onAiApplied = vi.fn();

    assistantApi.chat
      .mockResolvedValueOnce({
        reply: 'I’ve drafted seating for 12 using the available meeting furniture.',
        changed: true,
        preview: true,
        committed: false,
        proposal_id: 'prop-stale',
        layout_fingerprint: 'fp-1',
        summary: { score: 90 },
        diff: { additions: [{ id: 301, name: 'Rectangular Table (8-seater)' }], moves: [], removals: [] },
        placements: [{ AsstP_ID: 301, AsstP_X: 4, AsstP_Y: 4 }],
        undo: [],
      })
      .mockResolvedValueOnce({
        reply: 'The layout changed since this proposal was created, so I refreshed the preview for the current floor plan.',
        changed: true,
        preview: true,
        committed: false,
        stale_regenerated: true,
        proposal_id: 'prop-refreshed',
        layout_fingerprint: 'fp-2',
        summary: { score: 88 },
        diff: { additions: [{ id: 302, name: 'Rectangular Table (8-seater)' }], moves: [], removals: [] },
        placements: [{ AsstP_ID: 302, AsstP_X: 6, AsstP_Y: 6 }],
        undo: [],
      });

    renderAssistant({ onPreview, onAiApplied, currentLayoutRevision: 1 });
    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: '12' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    const applyBtn = await screen.findByRole('button', { name: 'Apply' });
    fireEvent.click(applyBtn);

    await screen.findByText(/The layout changed since this proposal was created/i);
    expect(onAiApplied).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
  });

  it('prevents duplicate submissions while processing and supports retry after failure', async () => {
    let rejectFirst;
    assistantApi.chat.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectFirst = reject; })
    );

    renderAssistant();
    const textarea = screen.getByPlaceholderText(/e\.g\. add 4 tables near the stage/i);
    fireEvent.change(textarea, { target: { value: 'add 4 tables' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    expect(assistantApi.chat).toHaveBeenCalledTimes(1);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(/Planning a layout/i);

    await act(async () => {
      rejectFirst(new Error('Temporary network outage'));
    });

    await screen.findByText(/Temporary network outage/i);
    const retryBtn = screen.getByRole('button', { name: 'Retry' });

    assistantApi.chat.mockResolvedValueOnce({
      reply: 'Hi! What are you planning for the venue?',
      changed: false,
      preview: false,
    });

    fireEvent.click(retryBtn);
    await screen.findByText('Hi! What are you planning for the venue?');
    expect(assistantApi.chat).toHaveBeenCalledTimes(2);
  });
});
