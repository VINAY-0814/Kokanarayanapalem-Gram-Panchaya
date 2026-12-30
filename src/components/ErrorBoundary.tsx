import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught UI error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F3] p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#DFE3D5] shadow-lg p-6 text-center space-y-3">
            <h2 className="text-lg font-bold text-[#162E21]">
              ఏదో లోపం జరిగింది / Something went wrong
            </h2>
            <p className="text-xs text-[#455B50] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              మళ్లీ లోడ్ చేయండి / Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
