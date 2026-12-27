import { Component, ErrorInfo, ReactNode } from 'react';
import { reportError } from '../lib/errorReporting';
import { isMissingChunk, reloadForUpdate } from '../lib/appUpdate';

interface Props {
  children: ReactNode;
  /** Covers the whole window (for the app itself) instead of the place of one screen. */
  full?: boolean;
  /** Trying again starts by itself when this changes (the person moved to another screen). */
  resetKey?: string;
}

/**
 * Shows a message instead of an empty page when a screen fails. A screen whose file is gone (a new
 * version was published while this tab was open) reloads the page once to get the new version.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  declare props: Readonly<Props>;
  declare setState: Component<Props, { failed: boolean }>['setState'];
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isMissingChunk(error)) { reloadForUpdate(); return; }
    reportError(error?.message || String(error), `${error?.stack || ''}\n${info.componentStack || ''}`);
  }

  componentDidUpdate(before: Props) {
    if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" dir="rtl" className={`text-center px-6 ${this.props.full ? 'fixed inset-0 z-[150] liquid-bg flex flex-col items-center justify-center' : 'py-16'}`}>
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">این صفحه باز نشد</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">اینترنتت رو چک کن و دوباره بارگذاری کن. اگه باز هم نشد، کمی بعد امتحان کن.</p>
        <div className="flex justify-center gap-2">
          <button onClick={() => window.location.reload()} className="px-5 py-3 rounded-2xl bg-teal-600 dark:bg-[#7C3AED] text-white dark:text-white text-sm font-bold">بارگذاری دوباره</button>
          <button onClick={() => window.history.back()} className="px-5 py-3 rounded-2xl glass-soft text-gray-800 dark:text-gray-200 text-sm font-bold">برگشت</button>
        </div>
      </div>
    );
  }
}
