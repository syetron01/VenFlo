import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { markReadAsync, markAllReadAsync, deleteNotificationAsync } from '../../store/notificationSlice';

export default function Notifications() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { notifications } = useSelector((state) => state.notifications);

  const userNotifs = notifications.filter((n) => n.Notif_UserID === currentUser?.User_ID);
  const categories = ['critical', 'warning', 'info'];

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">Notifications</h1>
        <button onClick={() => dispatch(markAllReadAsync())}
          className="text-sm text-venflo-blue hover:underline">Mark All as Read</button>
      </div>

      {categories.map((cat) => {
        const items = userNotifs.filter((n) => n.Notif_Type === cat);
        if (items.length === 0) return null;
        return (
          <div key={cat}>
            <h2 className="text-xs uppercase tracking-wide font-semibold text-venflo-gray-500 mb-2 capitalize">{cat}</h2>
            <div className="space-y-2">
              {items.map((n) => (
                <div key={n.Notif_ID}
                  className={`bg-white rounded-lg border p-4 flex items-start gap-3 transition-colors ${
                    n.Notif_IsRead ? 'border-venflo-gray-200' : 'border-l-4 border-l-venflo-blue border-venflo-gray-200'
                  }`}>
                  <span className="text-lg mt-0.5">
                    {n.Notif_Type === 'critical' ? '🔴' : n.Notif_Type === 'warning' ? '🟡' : '🔵'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className={`text-sm font-semibold ${n.Notif_IsRead ? 'text-venflo-gray-700' : 'text-venflo-gray-900'}`}>
                        {n.Notif_Title}
                      </h3>
                      {!n.Notif_IsRead && <span className="w-2 h-2 rounded-full bg-venflo-blue flex-shrink-0" />}
                    </div>
                    <p className="text-xs text-venflo-gray-500 mt-0.5">{n.Notif_Message}</p>
                    <div className="flex items-center gap-3 mt-2">
                      <Link to={n.Notif_ActionLink} className="text-xs text-venflo-blue font-semibold hover:underline">
                        {n.Notif_Action} →
                      </Link>
                      <button onClick={() => dispatch(markReadAsync(n.Notif_ID))}
                        className="text-xs text-venflo-gray-500 hover:text-venflo-gray-700">
                        Mark Read
                      </button>
                      <button onClick={() => dispatch(deleteNotificationAsync(n.Notif_ID))}
                        className="text-xs text-venflo-red hover:text-red-700">
                        Delete
                      </button>
                    </div>
                  </div>
                  <span className="text-[10px] text-venflo-gray-500 whitespace-nowrap">
                    {new Date(n.Notif_CreatedAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {userNotifs.length === 0 && (
        <p className="text-center py-12 text-venflo-gray-500">No notifications. All caught up!</p>
      )}
    </div>
  );
}
