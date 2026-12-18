import { Component, type ReactNode } from "react";

interface ErrorBoundaryProps {
  /** What renders after a child throws: the crash fallback at the root, `null` around decorative pieces. */
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

// React still needs a class for this. React itself reports the caught error to the console.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
