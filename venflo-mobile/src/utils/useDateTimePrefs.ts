import type { UserPreferences } from '../api/types';
import { useAppSelector } from '../store/hooks';

/** Current user's date/time preferences (empty object before login). */
export function useDateTimePrefs(): Partial<UserPreferences> {
  return useAppSelector((state) => state.auth.currentUser?.User_Preferences) ?? {};
}
