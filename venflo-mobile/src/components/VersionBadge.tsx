import { TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface VersionBadgeProps {
  version: number | null | undefined;
  /** When given, the badge opens the project's version history. */
  onPress?: () => void;
}

/**
 * The saved-version chip, mirroring the web project register's Version
 * column: v{N} from Proj_Version, read as v1 until a counter exists.
 */
export default function VersionBadge({ version, onPress }: VersionBadgeProps) {
  const { palette } = useTheme();
  const label = `v${version ?? 1}`;
  const body = (
    <View style={{ backgroundColor: palette.navyTint }} className="rounded-full px-2.5 py-1">
      <AppText variant="mono" className="text-[10.5px]" style={{ color: palette.blue }}>
        {label}
      </AppText>
    </View>
  );

  if (!onPress) return body;

  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Saved version ${label}. Open version history.`}
    >
      {body}
    </TouchableOpacity>
  );
}
