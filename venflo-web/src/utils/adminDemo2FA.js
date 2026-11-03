/**
 * Shared role helper.
 *
 * Admin authentication itself lives in the backend and the auth slice: the
 * password is configuration and the second factor is the current Manila time.
 * Nothing here makes an authentication decision.
 */
export const isAdminAccount = (user) => (user?.User_Type || user?.User_Role) === 'admin';
