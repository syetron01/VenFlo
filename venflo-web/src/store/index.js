import { combineReducers, configureStore } from '@reduxjs/toolkit';
import authReducer, {
  fetchProfile,
  login,
  loginUser,
  logout,
  registerUser,
  verify2FA,
} from './authSlice';
import projectReducer from './projectSlice';
import assetReducer from './assetSlice';
import complianceReducer from './complianceSlice';
import notificationReducer from './notificationSlice';
import adminReducer from './adminSlice';
import simulationReducer from './simulationSlice';
import assistantReducer from './assistantSlice';
import reportsReducer from './reportsSlice';

const appReducer = combineReducers({
  auth: authReducer,
  projects: projectReducer,
  assets: assetReducer,
  compliance: complianceReducer,
  notifications: notificationReducer,
  admin: adminReducer,
  simulation: simulationReducer,
  assistant: assistantReducer,
  reports: reportsReducer,
});

export function rootReducer(state, action) {
  if (state) {
    if (logout.match(action) || fetchProfile.rejected.match(action)) {
      return appReducer({ auth: state.auth, assets: state.assets }, action);
    }
    if (
      loginUser.fulfilled.match(action) ||
      verify2FA.fulfilled.match(action) ||
      registerUser.fulfilled.match(action) ||
      fetchProfile.fulfilled.match(action) ||
      login.match(action)
    ) {
      const prevUserId = state.auth?.currentUser?.User_ID;
      const nextUserId =
        action.payload?.user?.User_ID ?? action.payload?.User_ID ?? null;
      if (prevUserId != null && nextUserId != null && String(prevUserId) !== String(nextUserId)) {
        return appReducer({ auth: state.auth, assets: state.assets }, action);
      }
    }
  }
  return appReducer(state, action);
}

export const store = configureStore({
  reducer: rootReducer,
});
