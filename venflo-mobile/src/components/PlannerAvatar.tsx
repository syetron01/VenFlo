import { SvgXml } from 'react-native-svg';
import avatars from '../data/plannerAvatars.json';

export { avatars as plannerAvatars };
export function findPlannerAvatar(id?: string | null) { return avatars.find((avatar) => avatar.id === id); }

export default function PlannerAvatar({ avatarId, size = 40 }: { avatarId?: string | null; size?: number }) {
  const avatar = findPlannerAvatar(avatarId) || avatars[0];
  return <SvgXml xml={avatar.svg} width={size} height={size} accessibilityLabel={avatar.name} />;
}
