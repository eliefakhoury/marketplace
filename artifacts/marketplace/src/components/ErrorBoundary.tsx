import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props { children: React.ReactNode; fallback?: React.ReactNode }
interface State { hasError: boolean; error: Error | null }

/**
 * Top-level error boundary. Catches any render-time exception and shows a
 * recovery UI instead of blanking the entire page.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Log to console for debugging — never log PII
    console.error('[AutoMoto] Uncaught render error:', error.message, info.componentStack?.slice(0, 400));
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-5 px-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-red-500" />
          </div>
          <div className="max-w-sm">
            <h2 className="text-lg font-semibold text-gray-900">Une erreur inattendue s'est produite</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Rechargez la page ou revenez à l'accueil. Si le problème persiste, contactez le support.
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => window.history.back()}>Retour</Button>
            <Button onClick={() => window.location.reload()} className="gap-2">
              <RefreshCw className="w-4 h-4" />Recharger
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
