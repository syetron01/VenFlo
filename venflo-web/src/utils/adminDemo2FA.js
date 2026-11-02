// UI scaffolding only. Replace with server-verified Firebase MFA results.
export const ADMIN_DEMO_CODE = '637284';
export const isAdminAccount = (user) => (user?.User_Type || user?.User_Role) === 'admin';
