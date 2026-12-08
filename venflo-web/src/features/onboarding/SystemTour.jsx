import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import GuidedTour from '../../components/GuidedTour';

/* First-login system tour. It stays deliberately short: the shell's main
   destinations plus the two dashboard actions a new user needs. Screen-level
   tours cover the rest from their own "?" button. */
const PLANNER_STEPS = [
  { id: 'welcome', title: 'Welcome to VenFlo', body: 'A quick tour of where everything lives. Open a project any time to start building.' },
  { id: 'dashboard', title: 'Dashboard', side: 'right', target: '[data-tour="planner-nav-dashboard"]', body: 'Your portfolio overview: active venues, safety score, and recent activity.' },
  { id: 'projects', title: 'Projects', side: 'right', target: '[data-tour="planner-nav-projects"]', body: 'Every floor plan lives here. Open one to edit its layout and run its checks.' },
  { id: 'regulations', title: 'Regulations', side: 'right', target: '[data-tour="planner-nav-regulations"]', body: 'RA 9514 fire code references and the compliance guideline checklist.' },
  { id: 'settings', title: 'Settings', side: 'right', target: '[data-tour="planner-nav-settings"]', body: 'Your account, plan, and display preferences.' },
  { id: 'notifications', title: 'Notifications', side: 'right', target: '[data-tour="planner-nav-notifications"]', body: 'Compliance alerts and reminders land here.' },
  { id: 'create', title: 'Create new project', target: '[data-tour="dashboard-create"]', body: 'Start a venue: name it, choose its type, then draw the room or capture it with photos.' },
  { id: 'venues', title: 'Your venues', target: '[data-tour="dashboard-venues"]', body: 'Each venue is ranked worst-first. Open one to review its layout and checks.' },
  { id: 'done', title: 'You’re ready', body: 'That’s it. Use the workflow rail inside a project for Violation Check, Simulation and Heat Map, and the project menu in the Layout Editor to share the plan.' },
];

const ADMIN_STEPS = [
  { id: 'welcome', title: 'Welcome to VenFlo Admin', body: 'A quick tour of where each administrative tool lives.' },
  { id: 'dashboard', title: 'System Command Center', side: 'right', target: '[data-tour="admin-nav-dashboard"]', body: 'Platform health, critical logs, and rule counts at a glance.' },
  { id: 'logs', title: 'System Logs', side: 'right', target: '[data-tour="admin-nav-logs"]', body: 'The full audit trail, filterable by severity or module.' },
  { id: 'accounts', title: 'Manage Accounts', side: 'right', target: '[data-tour="admin-nav-accounts"]', body: 'Review flagged activity, block accounts, and change roles.' },
  { id: 'rules', title: 'Fire Code Rules', side: 'right', target: '[data-tour="admin-nav-fire-code-rules"]', body: 'Edit the RA 9514 thresholds every planner layout is checked against.' },
  { id: 'display', title: 'Display Management', side: 'right', target: '[data-tour="admin-nav-display-management"]', body: 'Maintain the assets and venue templates planners choose from.' },
  { id: 'settings', title: 'Admin Settings', side: 'right', target: '[data-tour="admin-nav-settings"]', body: 'System defaults, engine health, and security policies.' },
  { id: 'done', title: 'You’re ready', body: 'That’s the tour. Use Fire Code Rules and Display Management to keep every planner’s checks and assets current.' },
];

const storageKey = (role, userId) => `venflo.systemTour.${role}.${userId}`;
// Even if storage is unavailable, never auto-open the tour twice in one session.
const shownThisSession = new Set();

export default function SystemTour({ role = 'planner' }) {
  const currentUser = useSelector((state) => state.auth.currentUser);
  const userId = currentUser?.User_ID;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (userId == null) return undefined;
    const key = storageKey(role, userId);
    if (shownThisSession.has(key)) return undefined;
    let seen = false;
    try { seen = window.localStorage.getItem(key) === '1'; } catch { /* storage may be disabled */ }
    if (seen) return undefined;

    // Mark it as experienced the moment it is shown, so a reload, navigation,
    // or sign-out mid-tour never brings it back. It is a one-time thing.
    shownThisSession.add(key);
    try { window.localStorage.setItem(key, '1'); } catch { /* storage may be disabled */ }

    // Let the shell paint before the tour measures its targets.
    const timer = window.setTimeout(() => setOpen(true), 800);
    return () => window.clearTimeout(timer);
  }, [role, userId]);

  if (!open || userId == null) return null;

  return <GuidedTour steps={role === 'admin' ? ADMIN_STEPS : PLANNER_STEPS} allowScroll={false} onFinish={() => setOpen(false)} />;
}
