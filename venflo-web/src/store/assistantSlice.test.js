import { describe, expect, it } from 'vitest';
import assistantReducer, { clearFocus, setFocus, setPickMode } from './assistantSlice';
import { assistantChatAsync, assistantUndoAsync } from './projectSlice';

const initial = assistantReducer(undefined, { type: '@@INIT' });

describe('assistantSlice — shared pick state', () => {
  it('starts without the removed floating-panel state', () => {
    expect(initial).toEqual({ focus: null, pickMode: false, turnSeq: 0, lastTurn: null });
  });

  it('setFocus stores the point and disarms the picker', () => {
    const armed = assistantReducer(initial, setPickMode(true));
    const focused = assistantReducer(armed, setFocus([3, 4]));

    expect(focused.focus).toEqual([3, 4]);
    expect(focused.pickMode).toBe(false);
  });

  it('clearFocus resets the point and the picker', () => {
    const state = assistantReducer(
      { ...initial, focus: [1, 2], pickMode: true },
      clearFocus(),
    );

    expect(state.focus).toBeNull();
    expect(state.pickMode).toBe(false);
  });
});

describe('assistantSlice — turn reconciliation', () => {
  it('a changed turn bumps turnSeq and clears the consumed focus', () => {
    const state = assistantReducer(
      { ...initial, focus: [2, 2], pickMode: true },
      assistantChatAsync.fulfilled({
        changed: true,
        venue: { width: 20, height: 15 },
        placements: [{ id: 1 }],
        needs: null,
        room_defined: true,
      }),
    );

    expect(state.turnSeq).toBe(1);
    expect(state.focus).toBeNull();
    expect(state.lastTurn.placements).toEqual([{ id: 1 }]);
  });

  it('a question that changed nothing is ignored', () => {
    const state = assistantReducer(
      initial,
      assistantChatAsync.fulfilled({ changed: false }),
    );

    expect(state.turnSeq).toBe(0);
    expect(state.lastTurn).toBeNull();
  });

  it('a preview turn does not bump turnSeq or consume focus', () => {
    const withFocus = { ...initial, focus: [5, 5] };
    const state = assistantReducer(
      withFocus,
      assistantChatAsync.fulfilled({ changed: true, preview: true, placements: [{ id: 10 }] }),
    );

    expect(state.turnSeq).toBe(0);
    expect(state.focus).toEqual([5, 5]);
    expect(state.lastTurn).toBeNull();
  });

  it('an undo turn reconciles the same way', () => {
    const state = assistantReducer(
      initial,
      assistantUndoAsync.fulfilled({ changed: true, placements: [] }),
    );

    expect(state.turnSeq).toBe(1);
    expect(state.lastTurn.placements).toEqual([]);
  });
});
