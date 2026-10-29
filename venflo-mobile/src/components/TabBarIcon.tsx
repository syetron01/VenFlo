import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { IconProps } from './icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

interface TabBarIconProps {
  icon: ComponentType<IconProps>;
  focused: boolean;
  color: string;
}

/** The selected section is framed by four outlined corners, like a viewfinder. */
export default function TabBarIcon({ icon: Icon, focused, color }: TabBarIconProps) {
  const { palette } = useTheme();

  return (
    <View pointerEvents="none" accessible={false} style={styles.container}>
      {focused ? (
        <Svg width={30} height={30} viewBox="0 0 36 36" fill="none" style={StyleSheet.absoluteFill}>
          <Path
            d="M2 13V2H13V5H5V13ZM23 2H34V13H31V5H23ZM34 23V34H23V31H31V23ZM13 34H2V23H5V31H13Z"
            stroke={palette.blue}
            strokeWidth={1.4}
            strokeLinejoin="miter"
          />
        </Svg>
      ) : null}
      <Icon size={19} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
