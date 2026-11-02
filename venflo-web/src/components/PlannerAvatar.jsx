import avatars from '../data/plannerAvatars.json';

export { avatars as plannerAvatars };
export function findPlannerAvatar(id) { return avatars.find((avatar) => avatar.id === id); }

export default function PlannerAvatar({ avatarId, size = 40, className = '' }) {
  const avatar = findPlannerAvatar(avatarId) || avatars[0];
  return <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatar.svg)}`}
    alt={avatar.name} width={size} height={size} className={`rounded-full shrink-0 ${className}`} />;
}
