import { ChevronLeft } from 'lucide-react';
import { useLocation } from 'wouter';

// Pages where the back bar should be hidden (root-level destinations)
const HIDDEN_PATHS = ['/', '/listings', '/dealers', '/messages'];

export default function BackBar() {
  const [location] = useLocation();

  // Hide on root browsing pages
  if (HIDDEN_PATHS.includes(location) || location.startsWith('/messages')) return null;

  return (
    <div className="w-full bg-gray-300 border-b border-gray-400">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <button
          onClick={() => window.history.back()}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[44px]"
        >
          <ChevronLeft className="w-4 h-4" />
          Retour
        </button>
      </div>
    </div>
  );
}
