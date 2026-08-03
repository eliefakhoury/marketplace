import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { AuthProvider } from '@/hooks/useAuth';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ProtectedRoute from '@/components/ProtectedRoute';

import HomePage from '@/pages/HomePage';
import LoginPage from '@/pages/LoginPage';
import OnboardingPage from '@/pages/OnboardingPage';
import AccountPage from '@/pages/AccountPage';
import ListingsPage from '@/pages/ListingsPage';
import ListingDetailPage from '@/pages/ListingDetailPage';
import SellPage from '@/pages/SellPage';
import DealersPage from '@/pages/DealersPage';
import DealerPage from '@/pages/DealerPage';
import DealerRegisterPage from '@/pages/DealerRegisterPage';
import DealerDashboardPage from '@/pages/DealerDashboardPage';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: 1 } },
});

// Pages that should render without the shared Navbar/Footer
const BARE_PAGES = ['/login', '/onboarding'];

function Router() {
  return (
    <Switch>
      <Route path="/" component={HomePage} />
      <Route path="/login" component={LoginPage} />
      <Route path="/onboarding" component={() => <ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
      <Route path="/account" component={() => <ProtectedRoute><AccountPage /></ProtectedRoute>} />
      <Route path="/listings" component={ListingsPage} />
      <Route path="/listings/:id" component={ListingDetailPage} />
      <Route path="/sell" component={() => <ProtectedRoute><SellPage /></ProtectedRoute>} />
      <Route path="/dealers" component={DealersPage} />
      <Route path="/dealers/:id" component={DealerPage} />
      <Route path="/dealer/register" component={() => <ProtectedRoute><DealerRegisterPage /></ProtectedRoute>} />
      <Route path="/dealer/dashboard" component={() => <ProtectedRoute><DealerDashboardPage /></ProtectedRoute>} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <WouterRouter base={import.meta.env.BASE_URL}>
          <TooltipProvider>
            <div className="flex flex-col min-h-[100dvh]">
              <Navbar />
              <main className="flex-1">
                <Router />
              </main>
              <Footer />
            </div>
            <Toaster />
          </TooltipProvider>
        </WouterRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
