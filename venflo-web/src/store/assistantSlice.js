/**
 * Layout Assistant — the state the chat shares with the screens it runs on.
 *
 * The panel itself is not here: the Layout Editor hosts the Asset-tab chat,
 * and Review & Confirm hosts its own docked panel, each owning its transcript
 * locally. Two things still have to reach the screen underneath:
 *
 *   focus / pickMode   the point on the floor plan that "here" means. The
 *                      planner arms the picker in the chat and clicks the
 *                      Layout Editor's canvas, which is a different component
 *                      in a different route.
 *
 *   turnSeq / lastTurn what a turn just did. The Layout Editor has to reconcile
 *                      its own state afterwards — a selected asset the
 *                      assistant deleted, a queued write that would land on top
 *                      of it, an undo stack describing a layout that is gone.
 *                      It watches `turnSeq` and reads `lastTurn`.
 *
 * The conversation is deliberately NOT here. `messages` stays local to
 * LayoutAssistant: the server keeps no session and rebuilds context from the
 * last few messages on every send, so the transcript on screen *is* the
 * conversation.
 */

import { createSlice } from '@reduxjs/toolkit';
import { assistantBriefAsync, assistantChatAsync, assistantUndoAsync } from './projectSlice';

const initialState = {
  focus: null,          // [x, y] in metres, or null
  pickMode: false,      // armed: the next canvas click sets the point

  // Bumped once per turn that actually changed the layout. Screens key their
  // reconciliation on this counter rather than on `lastTurn`'s identity, which
  // would fire twice for one turn.
  turnSeq: 0,
  lastTurn: null,       // { venue, placements, needs, room_defined }
};

const assistantSlice = createSlice({
  name: 'assistant',
  initialState,
  reducers: {
    setFocus(state, action) {
      state.focus = action.payload;
      state.pickMode = false;      // one shot: arm, click, done
    },
    clearFocus(state) {
      state.focus = null;
      state.pickMode = false;
    },
    setPickMode(state, action) {
      state.pickMode = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addMatcher(
      (action) => action.type === assistantChatAsync.fulfilled.type
        || action.type === assistantBriefAsync.fulfilled.type
        || action.type === assistantUndoAsync.fulfilled.type,
      (state, action) => {
        const res = action.payload || {};
        if (res.changed === false || res.preview === true) return;
        state.turnSeq += 1;
        state.lastTurn = {
          venue: res.venue ?? null,
          placements: res.placements ?? null,
          needs: res.needs ?? null,
          room_defined: res.room_defined ?? null,
        };
        // The point belonged to the turn that used it.
        if (state.focus) state.focus = null;
      }
    );
  },
});

export const { setFocus, clearFocus, setPickMode } = assistantSlice.actions;

export default assistantSlice.reducer;
