import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import type { IconProps } from './icons/Icons';

interface TabBarIconProps {
  icon: ComponentType<IconProps>;
  color: string;
}

/**
 * Renders the tab glyph. The active state is framed by the tab bar's white
 * circle, so no separate focus frame is drawn here.
 */
export default function TabBarIcon({ icon: Icon, color }: TabBarIconProps) {
  return (
    <View pointerEvents="none" accessible={false} style={styles.container}>
      <Icon size={21} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
