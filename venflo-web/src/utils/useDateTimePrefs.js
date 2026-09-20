import { useSelector } from 'react-redux';

/**
 * The signed-in user's date/time preferences, for the formatters in
 * `datetime.js`. Returns an empty object before the profile loads, which makes
 * the formatters fall back to their defaults.
 */
export function useDateTimePrefs() {
  return useSelector((state) => state.auth.currentUser?.User_Preferences) || {};
}
