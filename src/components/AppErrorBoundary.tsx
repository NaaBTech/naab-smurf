import { Component, type ErrorInfo, type ReactNode } from 'react';
import { routeHref } from '../lib/router';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Last-resort boundary. A render or effect error must never leave the visitor
 * on a blank page with no way forward. Drafts live in localStorage and in the
 * share URL, so a reload is the safe recovery; clearing the saved draft stays
 * a deliberate choice in the Lab, never something this screen does by itself.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No telemetry by design. Keep the detail available for a bug report.
    console.error('NaaB Smurf render error', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash" role="alert">
        <p className="eyebrow">Something broke</p>
        <h1>This view stopped rendering.</h1>
        <p>
          Your draft is stored on this device, so reloading usually restores it. Nothing was sent
          anywhere, and the Draft Lab itself is still built from the same public data.
        </p>
        <div className="crash__actions">
          <button className="btn btn--primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="btn btn--secondary" href={routeHref('home')}>
            Back to the homepage
          </a>
        </div>
      </div>
    );
  }
}
