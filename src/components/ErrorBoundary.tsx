import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const rawMsg = error?.message || 'Terjadi kesalahan tidak terduga pada aplikasi.';
    const isQuotaError = rawMsg.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      errorMessage: rawMsg,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '', isQuotaError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h1 className="text-lg font-bold text-red-700">
              ⚠️ Terjadi Gangguan pada Aplikasi
            </h1>
            <p className="text-sm text-slate-700 leading-relaxed">
              {this.state.isQuotaError
                ? 'Batas kuota harian Firestore (free tier) telah tercapai. Kuota akan direset otomatis pada hari berikutnya.'
                : 'Sistem mendeteksi kendala akses data atau kesalahan runtime. Anda dapat memuat ulang halaman atau mencoba kembali.'}
            </p>
            <div className="p-3 bg-slate-100 border border-slate-200 rounded text-xs font-mono-num text-slate-700 break-words max-h-40 overflow-y-auto">
              {this.state.errorMessage}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
              >
                🔄 Coba Kembali
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                Muat Ulang Halaman
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
