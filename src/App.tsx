import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { MotionConfig, motion } from 'framer-motion';
import { AppProvider } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer, ToastViewport, TopNavbar } from './components/NavbarAndFooter';
import { HomePage } from './pages/HomePage';
import { CategoriesPage, DealsPage, SearchResultsPage } from './pages/SearchAndDealsPages';
import { ComparePage, ProductDetailPage } from './pages/ProductAndComparePages';
import {
  AlertsPage,
  DashboardPage,
  LoginPage,
  NotificationsPage,
  SettingsPage,
  WatchlistPage,
} from './pages/UserFeaturesPages';
import {
  AdminDashboardPage,
  SaleCalendarAndAssistantPage,
  StaticInfoPage,
} from './pages/AdminAndInfoPages';

function RouterShell() {
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [searchQuery, setSearchQuery] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') ?? '';
  });
  const [searchCategory, setSearchCategory] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('category') ?? 'all';
  });
  const [showBackToTop, setShowBackToTop] = useState(false);

  const navigate = (nextPath: string) => {
    const [pathnameOnly, qs] = nextPath.split('?');
    window.history.pushState({}, '', nextPath);
    setPath(pathnameOnly || '/');
    if (qs) {
      const p = new URLSearchParams(qs);
      setSearchQuery(p.get('q') ?? '');
      setSearchCategory(p.get('category') ?? 'all');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPop = () => {
      setPath(window.location.pathname || '/');
      const params = new URLSearchParams(window.location.search);
      setSearchQuery(params.get('q') ?? '');
      setSearchCategory(params.get('category') ?? 'all');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 420);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Keyboard shortcut: '/' focuses universal search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        const searchEl =
          document.getElementById('hero-universal-search') ||
          document.getElementById('search-page-input');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Dynamic document title for SEO & accessibility
  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'PriceRadar — Stop Overpaying. Start Tracking.',
      '/search': 'Search Products — PriceRadar',
      '/deals': 'Verified Deals & Price Drops — PriceRadar',
      '/categories': 'Categories — PriceRadar',
      '/compare': 'Compare Products Side by Side — PriceRadar',
      '/watchlist': 'Personal Watchlist — PriceRadar',
      '/alerts': 'Price Drop Alerts — PriceRadar',
      '/dashboard': 'Dashboard — PriceRadar',
      '/notifications': 'Notification Centre — PriceRadar',
      '/login': 'Sign In — PriceRadar',
      '/register': 'Create Account — PriceRadar',
      '/settings': 'Account Settings — PriceRadar',
      '/admin': 'Admin Console — PriceRadar',
      '/intelligence': 'Radar AI & Sale Calendar — PriceRadar',
      '/about': 'About — PriceRadar',
      '/contact': 'Contact — PriceRadar',
      '/privacy': 'Privacy Policy — PriceRadar',
      '/terms': 'Terms & Conditions — PriceRadar',
      '/affiliate-disclosure': 'Affiliate Disclosure — PriceRadar',
    };
    if (path.startsWith('/product/')) {
      document.title = `${path.replace('/product/', '').replace(/-/g, ' ')} — PriceRadar`;
    } else {
      document.title = titles[path] ?? 'Page Not Found — PriceRadar';
    }
  }, [path]);

  const renderPage = () => {
    if (path === '/') {
      return (
        <HomePage
          onNavigate={navigate}
          onSearchSubmit={(q) => {
            setSearchQuery(q);
            setSearchCategory('all');
            navigate(`/search${q ? `?q=${encodeURIComponent(q)}` : ''}`);
          }}
        />
      );
    }
    if (path === '/search') {
      return (
        <SearchResultsPage
          initialQuery={searchQuery}
          initialCategory={searchCategory}
          onNavigate={navigate}
        />
      );
    }
    if (path.startsWith('/product/')) {
      const slug = path.slice('/product/'.length);
      return <ProductDetailPage slug={slug} onNavigate={navigate} />;
    }
    if (path === '/price-history') {
      return <ProductDetailPage slug="apple-iphone-16" onNavigate={navigate} />;
    }
    if (path === '/deals') {
      return <DealsPage onNavigate={navigate} />;
    }
    if (path === '/categories') {
      return (
        <CategoriesPage
          onSelectCategory={(cat) => {
            setSearchCategory(cat);
            setSearchQuery('');
            navigate(`/search?category=${encodeURIComponent(cat)}`);
          }}
        />
      );
    }
    if (path === '/compare') {
      return <ComparePage onNavigate={navigate} />;
    }
    if (path === '/watchlist') {
      return <WatchlistPage onNavigate={navigate} />;
    }
    if (path === '/alerts') {
      return <AlertsPage onNavigate={navigate} />;
    }
    if (path === '/dashboard') {
      return <DashboardPage onNavigate={navigate} />;
    }
    if (path === '/notifications') {
      return <NotificationsPage />;
    }
    if (path === '/login' || path === '/register') {
      return <LoginPage onNavigate={navigate} />;
    }
    if (path === '/settings') {
      return <SettingsPage />;
    }
    if (path === '/admin') {
      return <AdminDashboardPage />;
    }
    if (path === '/intelligence') {
      return <SaleCalendarAndAssistantPage onNavigate={navigate} />;
    }
    if (path === '/about') return <StaticInfoPage page="about" onNavigate={navigate} />;
    if (path === '/contact') return <StaticInfoPage page="contact" onNavigate={navigate} />;
    if (path === '/privacy') return <StaticInfoPage page="privacy" onNavigate={navigate} />;
    if (path === '/terms') return <StaticInfoPage page="terms" onNavigate={navigate} />;
    if (path === '/affiliate-disclosure') {
      return <StaticInfoPage page="affiliate-disclosure" onNavigate={navigate} />;
    }
    return <StaticInfoPage page="404" onNavigate={navigate} />;
  };

  return (
    <div className="relative min-h-screen flex flex-col">
      <div className="ambient-backdrop" aria-hidden="true" />
      <TopNavbar currentPath={path} onNavigate={navigate} />

      <main className="relative z-10 flex-1">
        <motion.div
          key={path}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {renderPage()}
        </motion.div>
      </main>

      <Footer onNavigate={navigate} />
      <ToastViewport />

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed bottom-20 lg:bottom-8 left-4 sm:left-6 z-30 w-10 h-10 rounded-2xl liquid-glass-elevated flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-emerald-600 transition-colors"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppProvider>
          <RouterShell />
        </AppProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
