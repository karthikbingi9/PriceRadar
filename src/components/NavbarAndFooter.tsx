import { useState } from 'react';
import {
  Bell,
  Bookmark,
  Compass,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export function TopNavbar({
  currentPath,
  onNavigate,
}: {
  currentPath: string;
  onNavigate: (path: string) => void;
}) {
  const { theme, toggleTheme, user, signIn, notifications, compareIds, watchlist } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems = [
    { label: 'Deals', path: '/deals' },
    { label: 'Categories', path: '/categories' },
    { label: `Compare (${compareIds.length})`, path: '/compare' },
    { label: `Watchlist (${watchlist.length})`, path: '/watchlist' },
    { label: 'Dashboard', path: '/dashboard' },
  ];

  const handleLink = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <>
      <header className="sticky top-3 z-40 px-4 sm:px-6 max-w-7xl mx-auto">
        <div className="liquid-glass-elevated rounded-2xl px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            PriceRadar
          </a>

          {/* Zone 2: 5 concise single-line text links */}
          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const active = currentPath === item.path;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    handleLink(item.path);
                  }}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 py-1 ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 border-emerald-600 dark:border-emerald-400'
                      : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Theme Toggle + Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <a
              href="/notifications"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/notifications');
              }}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="hidden sm:flex relative w-10 h-10 rounded-xl items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-mono-num font-semibold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </a>

            {user ? (
              <button
                type="button"
                onClick={() => handleLink('/settings')}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                {user.displayName?.split(' ')[0] || 'Account'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLink('/login')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Slide-Down Glass Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden mt-2 liquid-glass-elevated rounded-2xl p-4 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Home', path: '/' },
                { label: 'Search', path: '/search' },
                { label: 'Deals', path: '/deals' },
                { label: 'Categories', path: '/categories' },
                { label: `Compare (${compareIds.length})`, path: '/compare' },
                { label: `Watchlist (${watchlist.length})`, path: '/watchlist' },
                { label: 'Price Alerts', path: '/alerts' },
                { label: 'Dashboard', path: '/dashboard' },
                { label: 'Notifications', path: '/notifications' },
                { label: 'Radar AI & Calendar', path: '/intelligence' },
                { label: 'Settings', path: '/settings' },
                { label: 'Admin Console', path: '/admin' },
                { label: 'About', path: '/about' },
              ].map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => handleLink(link.path)}
                  className={`text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    currentPath === link.path
                      ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signIn();
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
              >
                Continue with Google
              </button>
            )}
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation Dock (<= 10% viewport height) */}
      <nav
        className="lg:hidden fixed bottom-2 inset-x-3 z-40 liquid-glass-elevated rounded-2xl px-2 py-1.5 flex items-center justify-around"
        aria-label="Mobile Quick Navigation"
      >
        {[
          { label: 'Search', path: '/search', icon: Search },
          { label: 'Deals', path: '/deals', icon: Compass },
          { label: 'Compare', path: '/compare', icon: GitCompareArrows },
          { label: 'Watchlist', path: '/watchlist', icon: Bookmark },
          { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        ].map((item) => {
          const Icon = item.icon;
          const active = currentPath === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              className={`min-h-[44px] px-2.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

export function ToastViewport() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="liquid-glass-elevated rounded-2xl px-4 py-3 flex items-center justify-between gap-3 pointer-events-auto"
        >
          <span
            className={`text-sm font-medium ${
              toast.tone === 'error'
                ? 'text-red-600 dark:text-red-400'
                : toast.tone === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            {toast.title}
          </span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Footer({ onNavigate }: { onNavigate: (path: string) => void }) {
  const linkClass =
    'text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors text-left';

  return (
    <footer className="mt-20 pb-24 lg:pb-12 px-4 sm:px-6 max-w-7xl mx-auto">
      <div className="liquid-glass rounded-3xl p-8 sm:p-10 space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
              PriceRadar
            </span>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Transparent price tracking and historical deal scoring for Indian consumers across Amazon India and Flipkart.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Demonstration mode active until authorized Amazon PA-API 5.0 and Flipkart Affiliate credentials are configured.
            </p>
          </div>

          <div className="space-y-2.5 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Explore</h3>
            <button type="button" onClick={() => onNavigate('/search')} className={linkClass}>
              Universal Search
            </button>
            <button type="button" onClick={() => onNavigate('/deals')} className={linkClass}>
              Today&apos;s Best Deals
            </button>
            <button type="button" onClick={() => onNavigate('/categories')} className={linkClass}>
              Product Categories
            </button>
            <button type="button" onClick={() => onNavigate('/compare')} className={linkClass}>
              Side-by-Side Comparison
            </button>
          </div>

          <div className="space-y-2.5 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tracking Tools</h3>
            <button type="button" onClick={() => onNavigate('/watchlist')} className={linkClass}>
              Personal Watchlist
            </button>
            <button type="button" onClick={() => onNavigate('/alerts')} className={linkClass}>
              Price Drop Alerts
            </button>
            <button type="button" onClick={() => onNavigate('/dashboard')} className={linkClass}>
              User Dashboard
            </button>
            <button type="button" onClick={() => onNavigate('/intelligence')} className={linkClass}>
              Radar AI &amp; Sale Calendar
            </button>
            <button type="button" onClick={() => onNavigate('/admin')} className={linkClass}>
              Admin &amp; Worker Console
            </button>
          </div>

          <div className="space-y-2.5 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Transparency</h3>
            <button type="button" onClick={() => onNavigate('/about')} className={linkClass}>
              About PriceRadar
            </button>
            <button type="button" onClick={() => onNavigate('/contact')} className={linkClass}>
              Contact Support
            </button>
            <button type="button" onClick={() => onNavigate('/affiliate-disclosure')} className={linkClass}>
              Affiliate Disclosure
            </button>
            <button type="button" onClick={() => onNavigate('/privacy')} className={linkClass}>
              Privacy Policy
            </button>
            <button type="button" onClick={() => onNavigate('/terms')} className={linkClass}>
              Terms &amp; Conditions
            </button>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-200/70 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>© {new Date().getFullYear()} PriceRadar India. All prices shown in INR (₹).</span>
          <span>Zero fabricated prices · Authorized API architecture · WCAG AA contrast</span>
        </div>
      </div>
    </footer>
  );
}
