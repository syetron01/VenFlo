import { combineReducers, configureStore, type UnknownAction } from '@reduxjs/toolkit';
import authReducer, { fetchProfile, loginUser, logout, registerUser } from './authSlice';
import projectReducer from './projectSlice';
import complianceReducer from './complianceSlice';
import simulationReducer from './simulationSlice';
import notificationReducer from './notificationSlice';
import kbReducer from './kbSlice';
import reportsReducer from './reportsSlice';

const appReducer = combineReducers({
  auth: authReducer,
  projects: projectReducer,
  compliance: complianceReducer,
  simulation: simulationReducer,
  notifications: notificationReducer,
  kb: kbReducer,
  reports: reportsReducer,
});

export type RootState = ReturnType<typeof appReducer>;

export function rootReducer(state: RootState | undefined, action: UnknownAction): RootState {
  if (state) {
    if (logout.match(action) || fetchProfile.rejected.match(action)) {
      return appReducer({ auth: state.auth } as RootState, action);
    }
    if (
      loginUser.fulfilled.match(action) ||
      registerUser.fulfilled.match(action) ||
      fetchProfile.fulfilled.match(action)
    ) {
      const prevUserId = state.auth.currentUser?.User_ID;
      const nextUserId = action.payload?.User_ID;
      if (prevUserId != null && nextUserId != null && String(prevUserId) !== String(nextUserId)) {
        return appReducer({ auth: state.auth } as RootState, action);
      }
    }
  }
  return appReducer(state, action);
}

export const store = configureStore({
  reducer: rootReducer,
});

export type AppDispatch = typeof store.dispatch;
