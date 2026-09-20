import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { applyTheme } from '../utils/theme';

/**
 * Paints the signed-in user's accent theme on the document. Mounted once in
 * App, so the preference applies on login and refresh and reverts to the
 * default when nobody is signed in.
 */
export default function ThemeSync() {
  const theme = useSelector((state) => state.auth.currentUser?.User_Preferences?.theme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  return null;
}
