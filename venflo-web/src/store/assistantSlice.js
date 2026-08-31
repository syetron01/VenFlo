/**
 * Layout Assistant — the state the panel shares with the screens it floats over.
 *
 * The panel itself is mounted once, in the planner shell, so it survives moving
 * between Layout, Constraint Analysis, Simulation and Flow Analytics. That is
 * what makes the conversation continuous. But two things still have to reach
 * the screen underneath it:
 *
 *   focus / pickMode   the point on the floor plan that "here" means. The
 *                      planner arms the picker in the panel and clicks the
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
 * conversation. Putting it in the store would buy nothing and would outlive the
 * project it belongs to.
 */

import { createSlice } from '@reduxjs/toolkit';
import { assistantChatAsync, assistantUndoAsync } from './projectSlice';

const KEY = 'venflo.assistant.ui';

/* Position and open/minimised state persist across reloads. Storage can be
   unavailable (private mode, a blocked origin), and a panel that fails to open
   because of it would be a worse bug than losing its position — so every read
   and write is best-effort. */
function loadUi() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw);
    return {
      open: !!saved.open,
      minimized: !!saved.minimized,
      pos: saved.pos && typeof saved.pos.x === 'number' && typeof saved.pos.y === 'number'
        ? { x: saved.pos.x, y: saved.pos.y }
        : null,
    };
  } catch {
    return {};
  }
}

function saveUi(state) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({
      open: state.open, minimized: state.minimized, pos: state.pos,
    }));
  } catch {
    /* Not worth telling the planner about; the panel still works. */
  }
}

const persisted = loadUi();

const initialState = {
  open: persisted.open ?? false,
  minimized: persisted.minimized ?? false,
  // null means "no remembered position" — the panel places itself bottom-right
  // on first paint, once it knows the viewport.
  pos: persisted.pos ?? null,

  focus: null,          // [x, y] in metres, or null
  pickMode: false,      // armed: the next canvas click sets the point

  // Bumped once per turn that actually changed the layout. Screens key their
  // reconciliation on this counter rather than on `lastTurn`'s identity, which
  // would fire twice for one turn.
  turnSeq: 0,
  lastTurn: null,       // { venue, placements, needs, room_defined }

  // A turn that landed while the panel was minimised, so the launcher can say
  // there is something to read.
  unread: false,
};

const assistantSlice = createSlice({
  name: 'assistant',
  initialState,
  reducers: {
    openPanel(state) {
      state.open = true;
      state.minimized = false;
      state.unread = false;
      saveUi(state);
    },
    closePanel(state) {
      state.open = false;
      state.pickMode = false;      // an armed picker with no panel is a trap
      saveUi(state);
    },
    minimizePanel(state) {
      state.minimized = true;
      state.pickMode = false;
      saveUi(state);
    },
    togglePanel(state) {
      if (state.open && !state.minimized) {
        state.minimized = true;
        state.pickMode = false;
      } else {
        state.open = true;
        state.minimized = false;
        state.unread = false;
      }
      saveUi(state);
    },
    setPos(state, action) {
      state.pos = action.payload;
    },
    commitPos(state) {
      saveUi(state);               // called once at the end of a drag, not per frame
    },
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
    /* Leaving a project abandons the conversation about it, so the point that
       conversation was aiming at goes too. */
    resetForProject(state) {
      state.focus = null;
      state.pickMode = false;
      state.lastTurn = null;
      state.unread = false;
    },
  },
  extraReducers: (builder) => {
    builder.addMatcher(
      (action) => action.type === assistantChatAsync.fulfilled.type
        || action.type === assistantUndoAsync.fulfilled.type,
      (state, action) => {
        const res = action.payload || {};
        if (res.changed === false) return;   // a question changed nothing
        state.turnSeq += 1;
        state.lastTurn = {
          venue: res.venue ?? null,
          placements: res.placements ?? null,
          needs: res.needs ?? null,
          room_defined: res.room_defined ?? null,
        };
        // The point belonged to the turn that used it.
        if (state.focus) state.focus = null;
        if (state.minimized) state.unread = true;
      }
    );
  },
});

export const {
  openPanel, closePanel, minimizePanel, togglePanel,
  setPos, commitPos, setFocus, clearFocus, setPickMode, resetForProject,
} = assistantSlice.actions;

export default assistantSlice.reducer;
