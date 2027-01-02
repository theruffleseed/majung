"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

interface TableBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
  /** Lets the parent switch its layout (for example to show the 2D hand strip). */
  onFallback?: () => void;
}

interface TableBoundaryState {
  failed: boolean;
}

/**
 * Catches a 3D renderer crash (for example a lost WebGL context or an
 * unsupported GPU feature) and shows the 2D table instead of a blank screen.
 */
export class TableBoundary extends Component<TableBoundaryProps, TableBoundaryState> {
  override state: TableBoundaryState = { failed: false };

  static getDerivedStateFromError(): TableBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Logged for diagnostics; the fallback table keeps the match playable.
    console.error("[table] 3D table failed; showing the 2D table instead.", error, info.componentStack);
    this.props.onFallback?.();
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
