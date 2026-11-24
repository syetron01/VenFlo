import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import AppText from './AppText';
import { colors } from '../theme/colors';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('VenFlo UI ErrorBoundary caught:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#F3F5FA',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 400,
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            padding: 20,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            gap: 12,
          }}
        >
          <AppText variant="display-semibold" style={{ fontSize: 20, color: '#0F172A' }}>
            Something went wrong
          </AppText>
          <AppText style={{ fontSize: 13.5, lineHeight: 20, color: '#475569' }}>
            This screen ran into an unexpected error and could not render. Tap below to reload the view.
          </AppText>
          <ScrollView style={{ maxHeight: 96 }} showsVerticalScrollIndicator={false}>
            <AppText variant="mono" style={{ fontSize: 11, color: '#B91C1C' }}>
              {this.state.error.message || 'Unknown error'}
            </AppText>
          </ScrollView>
          <TouchableOpacity
            onPress={this.handleReset}
            accessibilityRole="button"
            style={{
              height: 46,
              borderRadius: 12,
              backgroundColor: colors.blue,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppText variant="body-semibold" style={{ fontSize: 14, color: '#FFFFFF' }}>
              Try again
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
}
