import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  deleteNotificationAsync,
  fetchNotifications,
  markAllReadAsync,
  markReadAsync,
} from '../../store/notificationSlice';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

export default function AdminNotifications() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications, status, error } = useSelector((state) => state.notifications);
  const dtPrefs = useDateTimePrefs();
  const [actionError, setActionError] = useState('');
  const [working, setWorking] = useState(null);
  const ownNotifications = notifications.filter((n) =>
    currentUser?.User_ID != null && String(n.Notif_UserID) === String(currentUser.User_ID)
  );
  const unreadCount = ownNotifications.filter((n) => !n.Notif_IsRead).length;

  const runAction = async (key, action) => {
    if (working) return;
    setWorking(key);
    setActionError('');
    try {
      await dispatch(action).unwrap();
    } catch (reason) {
      setActionError(typeof reason === 'string' ? reason : 'Could not update notifications. Please try again.');
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900">Notifications</h1>
          <p className="mt-0.5 text-[13px] text-venflo-text-soft">
            {unreadCount ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'You are all caught up.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => dispatch(fetchNotifications())}
            className="rounded-lg border border-venflo-border px-3 py-2 text-xs font-semibold text-venflo-blue hover:bg-venflo-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
            Refresh
          </button>
          <button type="button" disabled={!unreadCount || Boolean(working)}
            onClick={() => runAction('all', markAllReadAsync())}
            className="rounded-lg border border-venflo-border px-3 py-2 text-xs font-semibold text-venflo-blue hover:bg-venflo-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue disabled:cursor-not-allowed disabled:opacity-50">
            Mark all as read
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-venflo-red/30 bg-venflo-red-tint p-3 text-sm text-venflo-red">
          {error}{' '}
          <button type="button" onClick={() => dispatch(fetchNotifications())}
            className="font-bold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-red">
            Retry
          </button>
        </div>
      )}
      {actionError && <p role="alert" className="rounded-lg border border-venflo-red/30 bg-venflo-red-tint p-3 text-sm text-venflo-red">{actionError} Try the action again.</p>}

      {status === 'loading' && ownNotifications.length === 0 && <p role="status" className="text-sm text-venflo-text-soft">Loading notifications…</p>}
      {status !== 'loading' && ownNotifications.length === 0 && !error && (
        <p className="rounded-xl border border-venflo-border bg-white px-5 py-10 text-center text-sm text-venflo-text-soft">No notifications yet.</p>
      )}

      {ownNotifications.length > 0 && (
        <ul className="space-y-3">
          {ownNotifications.map((notification) => {
            const unread = !notification.Notif_IsRead;
            const actionLink = notification.Notif_ActionLink?.startsWith('/admin/') ? notification.Notif_ActionLink : null;
            return (
              <li key={notification.Notif_ID} className={`rounded-xl border bg-white p-4 ${unread ? 'border-venflo-blue/40' : 'border-venflo-border'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {unread && <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-full bg-venflo-blue" />}
                      <h2 className="text-sm font-bold text-venflo-gray-900">{notification.Notif_Title}</h2>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-venflo-gray-700">{notification.Notif_Message}</p>
                  </div>
                  <time className="shrink-0 text-[11px] text-venflo-text-soft" dateTime={notification.Notif_CreatedAt || undefined}>
                    {formatDateTime(notification.Notif_CreatedAt, dtPrefs)}
                  </time>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4 pl-4 text-xs font-semibold">
                  {actionLink && <Link to={actionLink} className="text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
                    {notification.Notif_Action || 'View details'} →
                  </Link>}
                  {unread && <button type="button" disabled={Boolean(working)}
                    onClick={() => runAction(notification.Notif_ID, markReadAsync(notification.Notif_ID))}
                    className="text-venflo-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue disabled:opacity-50">
                    {notification.Notif_Kind === 'regulatory' ? 'Acknowledge' : 'Mark as read'}
                  </button>}
                  <button type="button" disabled={Boolean(working)}
                    onClick={() => runAction(`delete-${notification.Notif_ID}`, deleteNotificationAsync(notification.Notif_ID))}
                    className="text-venflo-red hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-red disabled:opacity-50">
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
