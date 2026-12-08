import { authApi } from '../../api/endpoints';
import { firebaseChangePassword, isFirebaseConfigured } from '../../config/firebase';

/**
 * Shared admin password rules and write path.
 *
 * Kept in one place so the profile's "Update Admin Account" card and the
 * sign-in security panel cannot drift apart on validation or on which backend
 * actually receives the change.
 */
export function validatePasswordChange({ currentPassword, newPassword, confirmPassword }) {
  if (!currentPassword) return 'Enter your current password.';
  if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return 'New password must be at least 8 characters and include a letter and a number.';
  }
  if (newPassword === currentPassword) return 'New password must be different from your current password.';
  if (newPassword !== confirmPassword) return 'New password and confirmation do not match.';
  return null;
}

export async function changeAdminPassword({ currentPassword, newPassword }) {
  if (isFirebaseConfigured) {
    await firebaseChangePassword(currentPassword, newPassword);
    await authApi.changeAdminPassword({ firebase_updated: true }).catch(() => {});
    return;
  }
  await authApi.changeAdminPassword({
    current_password: currentPassword,
    new_password: newPassword,
    firebase_updated: false,
  });
}
