import { ChevronLeft } from 'lucide-react';
import { useLocation } from 'wouter';

type RouteInfo = { label: string; back: string };

/**
 * Route label map — add one entry here for every new page.
 * If a route is NOT listed, the bar still appears with just "Retour"
 * and uses browser history to go back, so new pages are covered automatically.
 */
function getRouteInfo(path: string): RouteInfo | null {
  if (path === '/account')                return { label: 'Mon compte',                       back: '/' };
  if (path === '/listings')               return { label: 'Annonces',                         back: '/' };
  if (path.startsWith('/listings/'))      return { label: 'Annonce',                          back: '/listings' };
  if (path === '/dealers')                return { label: 'Concessionnaires',                 back: '/' };
  if (path.startsWith('/dealers/'))       return { label: 'Concessionnaire',                  back: '/dealers' };
  if (path === '/sell')                   return { label: 'Vendre mon véhicule',               back: '/' };
  if (path === '/sell/formulaire')        return { label: 'Déposer une annonce',               back: '/sell' };
  if (path === '/sell/concessionnaire')   return { label: 'Vendre à un concessionnaire',       back: '/sell' };
  if (path.startsWith('/sell/modifier/')) return { label: "Modifier l'annonce",               back: '/account' };
  if (path.startsWith('/sell/boost/'))    return { label: "Booster l'annonce",                back: '/account' };
  if (path === '/dealer/register')        return { label: 'Devenir vendeur professionnel',    back: '/dealers' };
  if (path === '/dealer/dashboard')       return { label: 'Espace pro',                       back: '/' };
  if (path === '/messages' || path.startsWith('/messages/')) return { label: 'Messages',      back: '/' };
  if (path === '/admin')                  return { label: 'Administration',                   back: '/' };
  // ↑ Add new routes above this line.
  return null; // fallback: bar still shows, "Retour" uses history.back()
}

/**
 * Pages that manage their own sticky top header (step indicators, rich page headers, etc.)
 * BackBar is suppressed on these paths so there is no duplicate bar.
 */
const SELF_MANAGED = [
  '/dealer/marketplace',
  '/sell/formulaire',
  '/sell/concessionnaire',
  '/sell/modifier/',
  '/sell/boost/',
];

export default function BackBar() {
  const [location, setLocation] = useLocation();

  // Never show on home
  if (location === '/') return null;
  // Dealer listing detail has its own branded header with a back button
  if (/^\/dealers\/[^/]+\/annonces\//.test(location)) return null;
  // Suppress where the page has its own header
  if (SELF_MANAGED.some(p => location.startsWith(p))) return null;

  const info = getRouteInfo(location);

  return (
    <div className="w-full bg-neutral-200 border-b border-neutral-300">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 flex items-center gap-3">
        <button
          onClick={() => info ? setLocation(info.back) : window.history.back()}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors min-h-[44px]"
        >
          <ChevronLeft className="w-4 h-4" />
          Retour
        </button>
        {info && (
          <>
            <span className="text-xs text-muted-foreground/40 select-none">|</span>
            <span className="text-xs font-medium">{info.label}</span>
          </>
        )}
      </div>
    </div>
  );
}
