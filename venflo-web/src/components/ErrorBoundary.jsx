import { Component } from 'react';
import { isChunkLoadError } from '../utils/chunkRecovery';

/**
 * Catches render-time errors so one broken subtree cannot white-screen the
 * whole app. This matters most around the Konva canvases, where a single
 * malformed placement or missing asset dimension would otherwise take down
 * every route.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Kept as console output: there is no error-reporting service wired up.
    console.error('Render error caught by ErrorBoundary:', error, info);
  }

  handleReset = () => {
    if (isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunkError = isChunkLoadError(error);

    return (
      <div className="m-6 max-w-2xl rounded-xl border border-red-200 bg-red-50 p-6">
        <h2 className="text-base font-bold text-red-900">
          {chunkError ? 'A new version of VenFlo is available' : (this.props.title || 'Something went wrong')}
        </h2>
        <p className="mt-1 text-[13px] text-red-900/80">
          {chunkError
            ? 'The app was updated in the background or this section could not be loaded. Reload the page to continue.'
            : 'This section failed to render. The rest of the app is still usable.'}
        </p>
        <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-white/70 p-3 text-[11px] text-red-900">
          {error.message}
        </pre>
        <button onClick={this.handleReset}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-[12px] font-bold text-white hover:bg-red-700">
          {chunkError ? 'Reload page' : 'Try again'}
        </button>
      </div>
    );
  }
}
