import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import { useEffect } from 'react';
import { AuthProvider } from '@/hooks/useAuth';
import { ComparisonProvider } from '@/hooks/useComparison';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import Navbar from '@/components/Navbar';
import BackBar from '@/components/BackBar';
import Footer from '@/components/Footer';
import CookieBanner from '@/components/CookieBanner';
import CompareBar from '@/components/CompareBar';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import SellPage from '@/pages/SellPage';
import SellLandingPage from '@/pages/SellLandingPage';
import SellToDealerPage from '@/pages/SellToDealerPage';
import EditListingPage from '@/pages/EditListingPage';
import BoostPage from '@/pages/BoostPage';

import HomePage from '@/pages/HomePage';
import LoginPage from '@/pages/LoginPage';
import OnboardingPage from '@/pages/OnboardingPage';
import AccountPage from '@/pages/AccountPage';
import ListingsPage from '@/pages/ListingsPage';
import ListingDetailPage from '@/pages/ListingDetailPage';
import DealersPage from '@/pages/DealersPage';
import DealerProfilePage from '@/pages/DealerProfilePage';
import DealerPage from '@/pages/DealerPage';
import DealerRegisterPage from '@/pages/DealerRegisterPage';
import DealerDashboardPage from '@/pages/DealerDashboardPage';
import DealerMarketplacePage from '@/pages/DealerMarketplacePage';
import DealerListingDetailPage from '@/pages/DealerListingDetailPage';
import MessagesPage from '@/pages/MessagesPage';
import AdminPage from '@/pages/AdminPage';
import InspectorPortalPage from '@/pages/InspectorPortalPage';
import UserProfilePage from '@/pages/UserProfilePage';
import NotFound from '@/pages/not-found';
import AuctionSellPage from '@/pages/AuctionSellPage';
import AuctionDetailPage from '@/pages/AuctionDetailPage';
import AuctionBrowsePage from '@/pages/AuctionBrowsePage';
import ComparePage from '@/pages/ComparePage';
import WantedAdsPage from '@/pages/WantedAdsPage';
import { lazy, Suspense } from 'react';
import StaffPinGate from '@/components/StaffPinGate';

const CarValuePage = lazy(() => import('@/pages/CarValuePage'));
const SignDocumentPage = lazy(() => import('@/pages/SignDocumentPage'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: 1 } },
});

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location]);
  return null;
}

// ── Marketplace router (with AutoMoto navbar + footer) ──────────────────────
function MarketplaceRouter() {
  return (
    <Switch>
      <Route path="/" component={HomePage} />
      <Route path="/login" component={LoginPage} />
      <Route path="/onboarding" component={() => <ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
      <Route path="/account" component={() => <ProtectedRoute><ErrorBoundary><AccountPage /></ErrorBoundary></ProtectedRoute>} />
      <Route path="/signer/:token" component={SignDocumentPage} />
      <Route path="/listings" component={ListingsPage} />
      <Route path="/listings/:id" component={() => <ErrorBoundary><ListingDetailPage /></ErrorBoundary>} />
      <Route path="/dealers" component={DealersPage} />
      <Route path="/dealers/:dealerId/annonces/:listingId" component={DealerListingDetailPage} />
      <Route path="/dealers/:id" component={DealerProfilePage} />
      <Route path="/dealer/register" component={() => <ProtectedRoute><DealerRegisterPage /></ProtectedRoute>} />
      <Route path="/dealer/dashboard" component={() => <ProtectedRoute><ErrorBoundary><DealerDashboardPage /></ErrorBoundary></ProtectedRoute>} />
      <Route path="/dealer/marketplace" component={() => <ProtectedRoute><DealerMarketplacePage /></ProtectedRoute>} />
      <Route path="/messages" component={() => <ProtectedRoute><ErrorBoundary><MessagesPage /></ErrorBoundary></ProtectedRoute>} />
      <Route path="/messages/:id" component={() => <ProtectedRoute><ErrorBoundary><MessagesPage /></ErrorBoundary></ProtectedRoute>} />
      <Route path="/sell" component={SellLandingPage} />
      <Route path="/sell/formulaire" component={() => <ProtectedRoute><ErrorBoundary><SellPage /></ErrorBoundary></ProtectedRoute>} />
      <Route path="/sell/concessionnaire" component={() => <ProtectedRoute><SellToDealerPage /></ProtectedRoute>} />
      <Route path="/sell/modifier/:id" component={() => <ProtectedRoute><EditListingPage /></ProtectedRoute>} />
      <Route path="/sell/boost/:id" component={() => <ProtectedRoute><BoostPage /></ProtectedRoute>} />
      <Route path="/sell/enchere" component={() => <ProtectedRoute><AuctionSellPage /></ProtectedRoute>} />
      <Route path="/encheres" component={AuctionBrowsePage} />
      <Route path="/encheres/:id" component={() => <ErrorBoundary><AuctionDetailPage /></ErrorBoundary>} />
      <Route path="/compare" component={ComparePage} />
      <Route path="/cherche" component={WantedAdsPage} />
      <Route path="/estimateur" component={() => <Suspense fallback={null}><CarValuePage /></Suspense>} />
      <Route path="/profile/:userId" component={UserProfilePage} />
      <Route path="/admin" component={() => <ProtectedRoute requireAdmin><AdminPage /></ProtectedRoute>} />
      <Route path="/inspector" component={() => <ProtectedRoute requireAdmin><InspectorPortalPage /></ProtectedRoute>} />
      <Route component={NotFound} />
    </Switch>
  );
}

function MarketplaceShell() {
  usePushNotifications();
  return (
    <>
      <div className="flex flex-col min-h-[100dvh]">
        <Navbar />
        <BackBar />
        <main className="flex-1">
          <ScrollToTop />
          <ErrorBoundary>
            <MarketplaceRouter />
          </ErrorBoundary>
        </main>
        <Footer />
      </div>
      <CompareBar />
      <Toaster />
      <CookieBanner />
    </>
  );
}

// ── Storefront shell — no AutoMoto navbar or footer ─────────────────────────
// This is the dealer's own branded page, designed for their own domain.
// Header and footer will be custom-designed per dealer.
// The listing-detail route is also included so buyers can browse listings
// without leaving the dealer's branded experience (no AutoMoto nav).
function StorefrontShell() {
  return (
    <>
      <ScrollToTop />
      <Switch>
        <Route path="/dealers/:id/storefront" component={DealerPage} />
        <Route path="/dealers/:dealerId/annonces/:listingId" component={DealerListingDetailPage} />
      </Switch>
      <Toaster />
    </>
  );
}

// ── Root — decides which shell to use based on the path ────────────────────
// Storefront shell is used for:
//   • /dealers/:id/storefront          — the dealer's branded page
//   • /dealers/:id/annonces/:listingId?vitrine — listing detail reached from storefront
// ── Dealer shell — no AutoMoto navbar; the dealer portal is its own system ───
function DealerShell() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <StaffPinGate>
        <Switch>
          <Route path="/dealer/dashboard" component={() => <ProtectedRoute><ErrorBoundary><DealerDashboardPage /></ErrorBoundary></ProtectedRoute>} />
          <Route path="/dealer/marketplace" component={() => <ProtectedRoute><DealerMarketplacePage /></ProtectedRoute>} />
        </Switch>
      </StaffPinGate>
      <Toaster />
    </>
  );
}

function RootRouter() {
  const [location] = useLocation();
  const isStorefrontPath = /^\/dealers\/[^/]+\/storefront(\/|$)/.test(location);
  const isStorefrontListing = /^\/dealers\/[^/]+\/annonces\//.test(location)
    && (typeof window !== 'undefined' ? window.location.search.includes('vitrine') : location.includes('vitrine'));
  const isStorefront = isStorefrontPath || isStorefrontListing;
  const isDealerPortal = location.startsWith('/dealer/dashboard') || location.startsWith('/dealer/marketplace');
  if (isStorefront) return <StorefrontShell />;
  if (isDealerPortal) return <DealerShell />;
  return <MarketplaceShell />;
}

export default function App() {
  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ComparisonProvider>
            <WouterRouter base={import.meta.env.BASE_URL}>
              <TooltipProvider>
                <ErrorBoundary>
                  <RootRouter />
                </ErrorBoundary>
              </TooltipProvider>
            </WouterRouter>
          </ComparisonProvider>
        </AuthProvider>
      </QueryClientProvider>
    </HelmetProvider>
  );
}
