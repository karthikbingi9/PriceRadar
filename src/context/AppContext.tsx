import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, logOut, signInWithGoogle } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { formatINR } from '../shared/formatters';

export interface WatchlistEntry {
  id: string;
  productId: string;
  variantId: string;
  collectionName: string;
  targetPrice: number; // in Rupees for clean UI input
  savedPrice: number; // in Rupees
  notes?: string;
  createdAtIso: string;
}

export interface AlertRule {
  id: string;
  productId: string;
  variantId: string;
  alertType: 'target_price' | 'percentage_drop' | 'historical_low' | 'restock';
  targetPrice?: number; // in Rupees
  dropPercentage?: number;
  channels: ('in_app' | 'email' | 'push' | 'telegram')[];
  frequency: 'instant' | 'daily_digest';
  active: boolean;
  createdAtIso: string;
}

export interface AppNotification {
  id: string;
  productId: string;
  title: string;
  message: string;
  channel: 'in_app' | 'email' | 'push' | 'telegram';
  deliveryStatus: 'delivered' | 'queued' | 'deduplicated';
  read: boolean;
  createdAtIso: string;
}

export interface UserPreferencesState {
  displayName: string;
  role: 'user' | 'admin';
  plan: 'free' | 'pro';
  emailAlerts: boolean;
  pushAlerts: boolean;
  telegramChatId: string;
  alertFrequency: 'instant' | 'daily_digest' | 'weekly_digest';
}

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'success' | 'info' | 'error';
}

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  user: User | null;
  authReady: boolean;
  isAdminUser: boolean;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  watchlist: WatchlistEntry[];
  alerts: AlertRule[];
  notifications: AppNotification[];
  searchHistory: string[];
  compareIds: string[];
  preferences: UserPreferencesState;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, tone?: 'success' | 'info' | 'error') => void;
  addToWatchlist: (entry: Omit<WatchlistEntry, 'id' | 'createdAtIso'>) => Promise<void>;
  removeFromWatchlist: (id: string) => Promise<void>;
  updateWatchlistCollection: (id: string, collectionName: string, targetPrice: number) => Promise<void>;
  createAlert: (alert: Omit<AlertRule, 'id' | 'createdAtIso'>) => Promise<void>;
  toggleAlertActive: (id: string, active: boolean) => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  recordSearchQuery: (q: string) => Promise<void>;
  toggleCompareVariant: (variantId: string) => void;
  clearCompare: () => void;
  savePreferences: (next: Partial<UserPreferencesState>) => Promise<void>;
  evaluateDemoNotification: (productId: string, productName: string, currentPricePaise: number) => Promise<void>;
}

const DEFAULT_PREFERENCES: UserPreferencesState = {
  displayName: 'Guest Shopper',
  role: 'user',
  plan: 'free',
  emailAlerts: true,
  pushAlerts: false,
  telegramChatId: '',
  alertFrequency: 'instant',
};

const STORAGE_KEYS = {
  theme: 'priceradar_theme',
  watchlist: 'priceradar_guest_watchlist',
  alerts: 'priceradar_guest_alerts',
  notifications: 'priceradar_guest_notifications',
  history: 'priceradar_guest_history',
  compare: 'priceradar_compare_variants',
  prefs: 'priceradar_guest_prefs',
};

const AppContext = createContext<AppContextValue | null>(null);

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.watchlist);
      return raw ? (JSON.parse(raw) as WatchlistEntry[]) : [];
    } catch {
      return [];
    }
  });

  const [alerts, setAlerts] = useState<AlertRule[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.alerts);
      return raw ? (JSON.parse(raw) as AlertRule[]) : [];
    } catch {
      return [];
    }
  });

  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.notifications);
      return raw
        ? (JSON.parse(raw) as AppNotification[])
        : [
            {
              id: 'notif_welcome',
              productId: 'prod-iphone-16',
              title: 'Demonstration mode active',
              message:
                'PriceRadar is displaying illustrative Indian retail snapshots. Sign in with Google to persist watchlists and alerts across sessions.',
              channel: 'in_app',
              deliveryStatus: 'delivered',
              read: false,
              createdAtIso: new Date().toISOString(),
            },
          ];
    } catch {
      return [];
    }
  });

  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    if (typeof window === 'undefined') return ['Apple iPhone 16', 'Sony WH-1000XM5', 'MacBook Air M3'];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.history);
      return raw ? (JSON.parse(raw) as string[]) : ['Apple iPhone 16', 'Sony WH-1000XM5', 'MacBook Air M3'];
    } catch {
      return [];
    }
  });

  const [compareIds, setCompareIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return ['var-iphone-16-128-blk', 'var-s24u-256-gray'];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.compare);
      return raw ? (JSON.parse(raw) as string[]) : ['var-iphone-16-128-blk', 'var-s24u-256-gray'];
    } catch {
      return ['var-iphone-16-128-blk', 'var-s24u-256-gray'];
    }
  });

  const [preferences, setPreferences] = useState<UserPreferencesState>(() => {
    if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.prefs);
      return raw ? { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<UserPreferencesState>) } : DEFAULT_PREFERENCES;
    } catch {
      return DEFAULT_PREFERENCES;
    }
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (title: string, tone: 'success' | 'info' | 'error' = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.compare, JSON.stringify(compareIds));
  }, [compareIds]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  // Auth listener + Firestore user data hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        return;
      }

      const uid = nextUser.uid;
      try {
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          const initialProfile = {
            uid,
            email: nextUser.email ?? 'user@priceradar.in',
            displayName: (nextUser.displayName ?? 'PriceRadar Member').slice(0, 120),
            role: 'user',
            plan: 'free',
            emailAlerts: true,
            pushAlerts: false,
            alertFrequency: 'instant',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
          setPreferences({
            displayName: initialProfile.displayName,
            role: nextUser.email === 'karthikbingi9@gmail.com' ? 'admin' : 'user',
            plan: 'free',
            emailAlerts: true,
            pushAlerts: false,
            telegramChatId: '',
            alertFrequency: 'instant',
          });
        } else {
          const data = userSnap.data();
          setPreferences({
            displayName: String(data.displayName ?? nextUser.displayName ?? 'Member'),
            role: nextUser.email === 'karthikbingi9@gmail.com' || data.role === 'admin' ? 'admin' : 'user',
            plan: data.plan === 'pro' ? 'pro' : 'free',
            emailAlerts: Boolean(data.emailAlerts ?? true),
            pushAlerts: Boolean(data.pushAlerts ?? false),
            telegramChatId: String(data.telegramChatId ?? ''),
            alertFrequency: (data.alertFrequency as UserPreferencesState['alertFrequency']) ?? 'instant',
          });
        }

        const wlSnap = await getDocs(
          query(collection(db, 'users', uid, 'watchlists'), where('userId', '==', uid), limit(50))
        );
        setWatchlist(
          wlSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              productId: String(data.productId),
              variantId: String(data.variantId),
              collectionName: String(data.collectionName ?? 'General'),
              targetPrice: Number(data.targetPrice ?? 0),
              savedPrice: Number(data.savedPrice ?? 0),
              notes: data.notes ? String(data.notes) : undefined,
              createdAtIso: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            };
          })
        );

        const alertsSnap = await getDocs(
          query(collection(db, 'users', uid, 'alerts'), where('userId', '==', uid), limit(50))
        );
        setAlerts(
          alertsSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              productId: String(data.productId),
              variantId: String(data.variantId),
              alertType: data.alertType as AlertRule['alertType'],
              targetPrice: typeof data.targetPrice === 'number' ? data.targetPrice : undefined,
              dropPercentage: typeof data.dropPercentage === 'number' ? data.dropPercentage : undefined,
              channels: (data.channels as AlertRule['channels']) ?? ['in_app'],
              frequency: (data.frequency as AlertRule['frequency']) ?? 'instant',
              active: Boolean(data.active),
              createdAtIso: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            };
          })
        );

        const notifSnap = await getDocs(
          query(collection(db, 'users', uid, 'notifications'), where('userId', '==', uid), limit(30))
        );
        if (!notifSnap.empty) {
          setNotifications(
            notifSnap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                productId: String(data.productId),
                title: String(data.title),
                message: String(data.message),
                channel: data.channel as AppNotification['channel'],
                deliveryStatus: data.deliveryStatus as AppNotification['deliveryStatus'],
                read: Boolean(data.read),
                createdAtIso: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
              };
            })
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    });
    return unsub;
  }, []);

  const signIn = async () => {
    try {
      await signInWithGoogle();
      pushToast('Signed in with Google successfully.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      pushToast(msg, 'error');
    }
  };

  const signOutUser = async () => {
    await logOut();
    pushToast('Signed out cleanly.', 'info');
  };

  const addToWatchlist = async (entry: Omit<WatchlistEntry, 'id' | 'createdAtIso'>) => {
    const id = sanitizeId(`wl_${entry.variantId}`);
    const existing = watchlist.find((w) => w.variantId === entry.variantId);
    if (existing) {
      pushToast('This variant is already in your watchlist.', 'info');
      return;
    }
    const nextItem: WatchlistEntry = {
      ...entry,
      id,
      createdAtIso: new Date().toISOString(),
    };
    const updated = [nextItem, ...watchlist];
    setWatchlist(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'watchlists', id), {
          id,
          userId: user.uid,
          productId: sanitizeId(entry.productId),
          variantId: sanitizeId(entry.variantId),
          collectionName: entry.collectionName.slice(0, 64) || 'General',
          targetPrice: Math.max(0, Math.round(entry.targetPrice)),
          savedPrice: Math.max(0, Math.round(entry.savedPrice)),
          ...(entry.notes ? { notes: entry.notes.slice(0, 300) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/watchlists/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(updated));
    }
    pushToast('Added to your PriceRadar watchlist.', 'success');
  };

  const removeFromWatchlist = async (id: string) => {
    const updated = watchlist.filter((w) => w.id !== id);
    setWatchlist(updated);
    if (user) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'watchlists', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/watchlists/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(updated));
    }
    pushToast('Removed from watchlist.', 'info');
  };

  const updateWatchlistCollection = async (id: string, collectionName: string, targetPrice: number) => {
    const cleanCollection = collectionName.trim().slice(0, 64) || 'General';
    const cleanTarget = Math.max(0, Math.round(targetPrice));
    const updated = watchlist.map((w) =>
      w.id === id ? { ...w, collectionName: cleanCollection, targetPrice: cleanTarget } : w
    );
    setWatchlist(updated);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'watchlists', id), {
          collectionName: cleanCollection,
          targetPrice: cleanTarget,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/watchlists/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(updated));
    }
    pushToast('Watchlist target updated.', 'success');
  };

  const createAlert = async (alert: Omit<AlertRule, 'id' | 'createdAtIso'>) => {
    const id = sanitizeId(`al_${alert.variantId}_${Date.now()}`);
    const nextAlert: AlertRule = {
      ...alert,
      id,
      createdAtIso: new Date().toISOString(),
    };
    const updated = [nextAlert, ...alerts];
    setAlerts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'alerts', id), {
          id,
          userId: user.uid,
          productId: sanitizeId(alert.productId),
          variantId: sanitizeId(alert.variantId),
          alertType: alert.alertType,
          ...(typeof alert.targetPrice === 'number' ? { targetPrice: Math.round(alert.targetPrice) } : {}),
          ...(typeof alert.dropPercentage === 'number'
            ? { dropPercentage: Math.min(95, Math.max(1, Math.round(alert.dropPercentage))) }
            : {}),
          channels: alert.channels.slice(0, 4),
          frequency: alert.frequency,
          active: alert.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/alerts/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(updated));
    }
    pushToast('Price drop alert activated.', 'success');
  };

  const toggleAlertActive = async (id: string, active: boolean) => {
    const updated = alerts.map((a) => (a.id === id ? { ...a, active } : a));
    setAlerts(updated);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'alerts', id), {
          active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/alerts/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(updated));
    }
  };

  const deleteAlert = async (id: string) => {
    const updated = alerts.filter((a) => a.id !== id);
    setAlerts(updated);
    if (user) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'alerts', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/alerts/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(updated));
    }
    pushToast('Alert deleted.', 'info');
  };

  const markNotificationRead = async (id: string) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
    setNotifications(updated);
    if (user && !id.startsWith('notif_welcome')) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', id), { read: true });
      } catch {
        // Ignore if welcome seed item
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.notifications, JSON.stringify(updated));
    }
  };

  const recordSearchQuery = async (q: string) => {
    const clean = q.trim().slice(0, 200);
    if (!clean) return;
    const updated = [clean, ...searchHistory.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    setSearchHistory(updated);
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(updated));
    if (user) {
      const id = sanitizeId(`sh_${Date.now()}`);
      try {
        await setDoc(doc(db, 'users', user.uid, 'searchHistory', id), {
          id,
          userId: user.uid,
          query: clean,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking search history log
      }
    }
  };

  const toggleCompareVariant = (variantId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(variantId)) {
        return prev.filter((v) => v !== variantId);
      }
      if (prev.length >= 4) {
        pushToast('You can compare up to 4 product variants side by side.', 'info');
        return prev;
      }
      pushToast('Added variant to side-by-side comparison.', 'success');
      return [...prev, variantId];
    });
  };

  const clearCompare = () => setCompareIds([]);

  const savePreferences = async (next: Partial<UserPreferencesState>) => {
    const merged: UserPreferencesState = { ...preferences, ...next };
    setPreferences(merged);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: merged.displayName.slice(0, 120),
          emailAlerts: merged.emailAlerts,
          pushAlerts: merged.pushAlerts,
          telegramChatId: merged.telegramChatId.slice(0, 64),
          alertFrequency: merged.alertFrequency,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(merged));
    }
    pushToast('Notification & account preferences saved.', 'success');
  };

  const evaluateDemoNotification = async (
    productId: string,
    productName: string,
    currentPricePaise: number
  ) => {
    const id = sanitizeId(`notif_${Date.now()}`);
    const notif: AppNotification = {
      id,
      productId,
      title: `Price Alert Triggered: ${productName}`,
      message: `Current best offer is ${formatINR(currentPricePaise)}. Deduplication verified; alert dispatched to active channels.`,
      channel: 'in_app',
      deliveryStatus: 'delivered',
      read: false,
      createdAtIso: new Date().toISOString(),
    };
    const updated = [notif, ...notifications];
    setNotifications(updated);
    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'notifications', id), {
          id,
          userId: user.uid,
          productId: sanitizeId(productId),
          title: notif.title.slice(0, 160),
          message: notif.message.slice(0, 500),
          channel: 'in_app',
          deliveryStatus: 'delivered',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/notifications/${id}`);
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.notifications, JSON.stringify(updated));
    }
    pushToast(`Test alert delivered for ${productName}.`, 'success');
  };

  const isAdminUser = useMemo(() => {
    return user?.email === 'karthikbingi9@gmail.com' || preferences.role === 'admin';
  }, [user, preferences.role]);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        user,
        authReady,
        isAdminUser,
        signIn,
        signOutUser,
        watchlist,
        alerts,
        notifications,
        searchHistory,
        compareIds,
        preferences,
        toasts,
        dismissToast,
        pushToast,
        addToWatchlist,
        removeFromWatchlist,
        updateWatchlistCollection,
        createAlert,
        toggleAlertActive,
        deleteAlert,
        markNotificationRead,
        recordSearchQuery,
        toggleCompareVariant,
        clearCompare,
        savePreferences,
        evaluateDemoNotification,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
