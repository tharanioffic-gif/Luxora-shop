import React from "react";

/** Catches a crash while rendering, or a page file that failed to download, and offers a way out. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="page flex min-h-[60vh] flex-col items-center justify-center text-center">
        <h1 className="mb-3 text-4xl">Something came undone</h1>
        <p className="mb-7 max-w-md text-taupe">This page hit an error. Reloading usually fixes it, and your bag is safe.</p>
        <button onClick={() => window.location.reload()} className="btn-luxury">
          Reload the page
        </button>
      </div>
    );
  }
}
