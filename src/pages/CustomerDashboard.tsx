import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  Menu,
  PlusCircle,
  RefreshCw,
  Server,
  Settings,
  Shield,
  ShoppingCart,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  closeTicketByCustomer,
  createSupportTicket,
  fetchActivePackages,
  fetchActivePaymentMethods,
  fetchCustomerDeposits,
  fetchCustomerOrders,
  fetchCustomerTickets,
  fetchCustomerTransactions,
  fetchCustomerVpsInstances,
  fetchSiteSettings,
  fetchVerifiedLocations,
  formatCurrency,
  formatTimestamp,
  placeVpsOrder,
  submitDepositRequest,
  updateCustomerProfile,
} from '../lib/dbService';
import type {
  DashboardStatsConfig,
  DepositRequest,
  DurationDays,
  LocationNode,
  PaymentMethod,
  ServiceCategory,
  SiteSettings,
  SupportTicket,
  TicketCategory,
  VpsInstance,
  VpsOrder,
  VpsPackage,
  WalletTransaction,
} from '../types';

export type CustomerTab =
  | 'overview'
  | 'buy-vps'
  | 'add-funds'
  | 'my-vps'
  | 'transactions'
  | 'support'
  | 'profile';

interface CustomerDashboardProps {
  initialTab?: CustomerTab;
  preselectedPackage?: VpsPackage | null;
  onGoHome: () => void;
  onGoAdmin?: () => void;
}

const CATEGORIES: ServiceCategory[] = ['Windows VPS', 'Linux VPS', 'Residential RDP'];
const DURATIONS: { days: DurationDays; label: string }[] = [
  { days: 1, label: '1 Day' },
  { days: 7, label: '7 Days' },
  { days: 15, label: '15 Days' },
  { days: 30, label: '30 Days' },
];

function isVpsCurrentlyActive(v: VpsInstance): boolean {
  if (v.status !== 'active' && v.status !== 'expiring_soon') return false;
  if (!v.expiryDate) return true;
  const parsed = Date.parse(`${v.expiryDate}T23:59:59Z`);
  if (Number.isNaN(parsed)) return true;
  return parsed >= Date.now();
}

function getTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function CustomerDashboard({
  initialTab = 'overview',
  preselectedPackage = null,
  onGoHome,
  onGoAdmin,
}: CustomerDashboardProps) {
  const { firebaseUser, profile, isAdmin, logout, resendVerification, refreshVerificationStatus } = useAuth();
  const { notify } = useToast();

  const canOpenAdmin =
    isAdmin &&
    !!firebaseUser?.emailVerified &&
    firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const [tab, setTab] = useState<CustomerTab>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(true);

  const [packages, setPackages] = useState<VpsPackage[]>([]);
  const [locations, setLocations] = useState<LocationNode[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [orders, setOrders] = useState<VpsOrder[]>([]);
  const [vpsList, setVpsList] = useState<VpsInstance[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const [statsConfig, setStatsConfig] = useState<DashboardStatsConfig | null>(null);

  // Add Funds state
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [depositAmount, setDepositAmount] = useState('50');
  const [depositRef, setDepositRef] = useState('');
  const [depositNotes, setDepositNotes] = useState('');
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

  // Buy VPS state
  const [buyCategory, setBuyCategory] = useState<ServiceCategory>(
    preselectedPackage?.category || 'Windows VPS'
  );
  const [buyDuration, setBuyDuration] = useState<DurationDays>(
    preselectedPackage?.durationDays || 30
  );
  const [selectedPkgId, setSelectedPkgId] = useState<string>(preselectedPackage?.id || '');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // My VPS state
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [actionModal, setActionModal] = useState<{
    mode: 'renewal' | 'upgrade';
    vps: VpsInstance;
  } | null>(null);
  const [modalPackageId, setModalPackageId] = useState('');
  const [submittingVpsAction, setSubmittingVpsAction] = useState(false);

  // Transactions filter
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');

  // Support state
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<TicketCategory>('technical');
  const [ticketVpsId, setTicketVpsId] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Profile state
  const [profileName, setProfileName] = useState(profile?.name || '');
  const [profilePhone, setProfilePhone] = useState(profile?.phone || '');
  const [profileCompany, setProfileCompany] = useState(profile?.company || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile) {
      setProfileName(profile.name || '');
      setProfilePhone(profile.phone || '');
      setProfileCompany(profile.company || '');
    }
  }, [profile]);

  const loadAll = useCallback(async () => {
    if (!firebaseUser?.uid) return;
    setLoadingData(true);
    try {
      const [pkgs, locs, methods, deps, ords, vpss, txs, tkts, site] = await Promise.all([
        fetchActivePackages(),
        fetchVerifiedLocations(),
        fetchActivePaymentMethods(),
        fetchCustomerDeposits(firebaseUser.uid),
        fetchCustomerOrders(firebaseUser.uid),
        fetchCustomerVpsInstances(firebaseUser.uid),
        fetchCustomerTransactions(firebaseUser.uid),
        fetchCustomerTickets(firebaseUser.uid),
        fetchSiteSettings().catch(() => null),
      ]);

      setPackages(pkgs);
      setLocations(locs);
      setPaymentMethods(methods);
      setDeposits(deps);
      setOrders(ords);
      setVpsList(vpss);
      setTransactions(txs);
      setTickets(tkts);
      setSiteSettings(site);

      if (methods.length > 0 && !selectedMethodId) {
        setSelectedMethodId(methods[0].id);
      }
      if (locs.length > 0 && !selectedLocationId) {
        setSelectedLocationId(locs[0].id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load dashboard data.', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser?.uid, notify, selectedMethodId, selectedLocationId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!firebaseUser?.uid) return;

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('userId', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VpsOrder)
          .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
        setOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubVps = onSnapshot(
      query(collection(db, 'vpsInstances'), where('userId', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VpsInstance)
          .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
        setVpsList(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'vpsInstances');
      }
    );

    const unsubStats = onSnapshot(
      doc(db, 'dashboardStats', 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<DashboardStatsConfig>;
          if (typeof data.manualTotalUsers === 'number') {
            setStatsConfig({
              manualTotalUsers: data.manualTotalUsers,
              updatedBy: data.updatedBy || ADMIN_EMAIL,
              updatedAt: data.updatedAt,
            });
          } else {
            setStatsConfig(null);
          }
        } else {
          setStatsConfig(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'dashboardStats/global');
      }
    );

    return () => {
      unsubOrders();
      unsubVps();
      unsubStats();
    };
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (preselectedPackage) {
      setBuyCategory(preselectedPackage.category);
      setBuyDuration(preselectedPackage.durationDays);
      setSelectedPkgId(preselectedPackage.id);
      setTab('buy-vps');
    }
  }, [preselectedPackage]);

  const filteredBuyPackages = useMemo(() => {
    return packages.filter((p) => p.category === buyCategory && p.durationDays === buyDuration);
  }, [packages, buyCategory, buyDuration]);

  const selectedPackage = useMemo(() => {
    return (
      packages.find((p) => p.id === selectedPkgId) ||
      filteredBuyPackages[0] ||
      null
    );
  }, [packages, selectedPkgId, filteredBuyPackages]);

  const eligibleLocations = useMemo(() => {
    if (!selectedPackage) return locations;
    const allowed = selectedPackage.availableLocationIds || [];
    if (allowed.length === 0) return locations;
    const filtered = locations.filter((l) => allowed.includes(l.id));
    return filtered.length > 0 ? filtered : locations;
  }, [locations, selectedPackage]);

  useEffect(() => {
    if (eligibleLocations.length > 0 && !eligibleLocations.some((l) => l.id === selectedLocationId)) {
      setSelectedLocationId(eligibleLocations[0].id);
    }
  }, [eligibleLocations, selectedLocationId]);

  const selectedMethod = useMemo(() => {
    return paymentMethods.find((m) => m.id === selectedMethodId) || paymentMethods[0] || null;
  }, [paymentMethods, selectedMethodId]);

  const activeVpsCount = useMemo(
    () => vpsList.filter(isVpsCurrentlyActive).length,
    [vpsList]
  );

  const totalOrdersCount = orders.length;

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'provisioning').length,
    [orders]
  );

  const manualTotalUsers =
    typeof statsConfig?.manualTotalUsers === 'number' ? statsConfig.manualTotalUsers : 0;

  const filteredTransactions = useMemo(() => {
    if (txTypeFilter === 'all') return transactions;
    return transactions.filter((t) => t.type === txTypeFilter);
  }, [transactions, txTypeFilter]);

  function copyValue(key: string, val: string) {
    navigator.clipboard.writeText(val).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    });
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !selectedMethod) return;
    const numericAmount = Number(depositAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      notify('Enter a valid deposit amount.', 'error');
      return;
    }

    setSubmittingDeposit(true);
    try {
      await submitDepositRequest({
        profile,
        method: selectedMethod,
        amount: numericAmount,
        reference: depositRef,
        notes: depositNotes,
      });
      notify(
        'Deposit request submitted as Pending. Wallet balance will be credited after administrator verification.',
        'success'
      );
      setDepositRef('');
      setDepositNotes('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit deposit request.', 'error');
    } finally {
      setSubmittingDeposit(false);
    }
  }

  async function handlePurchaseVps() {
    if (!profile || !selectedPackage || !selectedLocationId) {
      notify('Select a valid VPS package and verified US location.', 'error');
      return;
    }
    if (profile.walletBalance < selectedPackage.priceUsd) {
      notify('Insufficient wallet balance. Please add funds first.', 'error');
      setTab('add-funds');
      return;
    }

    setSubmittingOrder(true);
    try {
      await placeVpsOrder({
        uid: profile.uid,
        packageId: selectedPackage.id,
        locationId: selectedLocationId,
        orderType: 'new',
        customerNotes: orderNotes,
      });
      notify(
        `Order placed for ${selectedPackage.name}. Wallet debited atomically; awaiting manual provisioning.`,
        'success'
      );
      setOrderNotes('');
      await loadAll();
      setTab('my-vps');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Order failed.', 'error');
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleConfirmVpsAction(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !actionModal || !modalPackageId) return;
    const pkg = packages.find((p) => p.id === modalPackageId);
    if (!pkg) return;

    const matchedLoc =
      locations.find((l) => `${l.city}, ${l.state}` === actionModal.vps.locationName) ||
      locations[0];
    if (!matchedLoc) {
      notify('No verified location available for this action.', 'error');
      return;
    }

    if (profile.walletBalance < pkg.priceUsd) {
      notify('Insufficient wallet balance. Please fund your wallet first.', 'error');
      setActionModal(null);
      setTab('add-funds');
      return;
    }

    setSubmittingVpsAction(true);
    try {
      await placeVpsOrder({
        uid: profile.uid,
        packageId: pkg.id,
        locationId: matchedLoc.id,
        orderType: actionModal.mode,
        targetVpsId: actionModal.vps.id,
        customerNotes: `${actionModal.mode.toUpperCase()} request for ${actionModal.vps.vpsName} (${actionModal.vps.ipAddress})`,
      });
      notify(
        `${actionModal.mode === 'renewal' ? 'Renewal' : 'Upgrade'} order submitted and paid from wallet.`,
        'success'
      );
      setActionModal(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Request failed.', 'error');
    } finally {
      setSubmittingVpsAction(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    if (ticketSubject.trim().length < 2 || ticketMessage.trim().length < 4) {
      notify('Enter a clear subject and detailed message.', 'error');
      return;
    }
    setSubmittingTicket(true);
    try {
      await createSupportTicket({
        profile,
        subject: ticketSubject,
        category: ticketCategory,
        message: ticketMessage,
        relatedVpsId: ticketVpsId || undefined,
      });
      notify('Support ticket opened.', 'success');
      setTicketSubject('');
      setTicketMessage('');
      setTicketVpsId('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create ticket.', 'error');
    } finally {
      setSubmittingTicket(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    try {
      await updateCustomerProfile(profile.uid, {
        name: profileName,
        phone: profilePhone,
        company: profileCompany,
      });
      notify('Profile settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  function exportTransactionsCsv() {
    const header = 'Transaction ID,Type,Direction,Amount USD,Balance After USD,Status,Reference,Date\n';
    const rows = filteredTransactions
      .map((t) =>
        [
          t.id,
          t.type,
          t.direction,
          t.amount.toFixed(2),
          t.balanceAfter.toFixed(2),
          t.status,
          `"${(t.reference || '').replace(/"/g, '""')}"`,
          `"${formatTimestamp(t.createdAt)}"`,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usa-residential-cloud-transactions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const navItems: { id: CustomerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'buy-vps', label: 'Buy VPS', icon: ShoppingCart },
    { id: 'add-funds', label: 'Add Funds', icon: PlusCircle },
    { id: 'my-vps', label: 'My VPS', icon: Server },
    { id: 'transactions', label: 'Transaction History', icon: History },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'profile', label: 'Profile Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-transparent text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-blue-900/50 bg-[#040814]/82 backdrop-blur-xl">
        <div className="h-16 px-5 border-b border-blue-900/50 flex items-center justify-between">
          <button
            type="button"
            onClick={onGoHome}
            className="text-base font-bold text-white tracking-tight font-display whitespace-nowrap hover:text-cyan-200 transition-colors"
          >
            USA Residential Cloud
          </button>
        </div>

        <div className="p-4 border-b border-blue-900/50">
          <p className="text-xs text-slate-400">Available Wallet</p>
          <p className="text-2xl font-bold text-cyan-300 tabular-nums mt-0.5">
            {formatCurrency(profile?.walletBalance ?? 0)}
          </p>
          <button
            type="button"
            onClick={() => setTab('add-funds')}
            className="mt-3 w-full py-2 px-3 rounded-lg dc-btn-primary text-white text-xs font-semibold"
          >
            Add Funds
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? 'dc-rgb-selected text-white'
                    : 'text-slate-400 hover:text-cyan-200 hover:bg-blue-950/35'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-blue-900/50 space-y-1.5">
          {canOpenAdmin && onGoAdmin && (
            <button
              type="button"
              onClick={onGoAdmin}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-violet-200 bg-violet-600/15 border border-violet-400/35 hover:bg-violet-600/25 hover:shadow-[0_0_16px_-6px_rgba(167,139,250,0.55)] transition-all"
            >
              <Shield className="w-4 h-4 shrink-0" />
              Switch to Admin Panel
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-cyan-200 hover:bg-blue-950/35 transition-colors"
          >
            <Home className="w-4 h-4 shrink-0" />
            Public Homepage
          </button>
          <button
            type="button"
            onClick={() => logout().then(onGoHome)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-72 max-w-full bg-[#040814]/95 border-r border-blue-900/60 flex flex-col p-4 z-10 overflow-y-auto backdrop-blur-xl">
            <div className="flex items-center justify-between pb-4 border-b border-blue-900/50">
              <span className="font-bold text-white font-display">Customer Portal</span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="text-slate-400 hover:text-cyan-300">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 border-b border-blue-900/50">
              <p className="text-xs text-slate-400">Wallet Balance</p>
              <p className="text-xl font-bold text-cyan-300 tabular-nums">
                {formatCurrency(profile?.walletBalance ?? 0)}
              </p>
            </div>
            <nav className="flex-1 py-3 space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                      active ? 'dc-rgb-selected text-white' : 'text-slate-300 hover:bg-blue-950/35'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-cyan-300' : ''}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-blue-900/50 space-y-2">
              {canOpenAdmin && onGoAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    onGoAdmin();
                  }}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-violet-200 bg-violet-600/15 border border-violet-400/35 flex items-center justify-center gap-2"
                >
                  <Shield className="w-4 h-4" />
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={() => logout().then(onGoHome)}
                className="w-full py-2.5 px-3 rounded-lg dc-btn-ghost text-xs flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-blue-900/50 bg-[#02040A]/75 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="dc-neon-line absolute inset-x-0 bottom-0 opacity-60" aria-hidden="true" />
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg dc-btn-ghost text-slate-300"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 truncate">
                Customer Portal / <span className="text-cyan-200 font-medium">{navItems.find((n) => n.id === tab)?.label}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={loadAll}
              disabled={loadingData}
              className="p-2 rounded-lg dc-btn-ghost text-slate-300"
              title="Refresh data"
              aria-label="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin text-cyan-300' : ''}`} />
            </button>
            <div className="hidden sm:block text-right">
              <p className="text-xs font-medium text-white truncate max-w-[160px]">{profile?.name}</p>
              <p className="text-[11px] text-cyan-300/80 truncate max-w-[160px]">{profile?.email}</p>
            </div>
          </div>
        </header>

        <main key={tab} className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto space-y-6 dc-panel-enter">
          {firebaseUser && !firebaseUser.emailVerified && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Please verify your email address ({firebaseUser.email}) to secure your account
                  {firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
                    ? ' and unlock Administrator privileges.'
                    : '.'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    resendVerification()
                      .then(() => notify('Verification email sent.', 'success'))
                      .catch((e) => notify(e.message, 'error'))
                  }
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-xs font-medium whitespace-nowrap"
                >
                  Resend Verification
                </button>
                <button
                  type="button"
                  onClick={() =>
                    refreshVerificationStatus()
                      .then((verified) =>
                        notify(
                          verified
                            ? 'Email verification confirmed.'
                            : 'Email is not verified yet. Please click the link in your inbox.',
                          verified ? 'success' : 'info'
                        )
                      )
                      .catch((e) => notify(e.message, 'error'))
                  }
                  className="px-3 py-1.5 rounded-lg border border-amber-400/35 hover:bg-amber-500/20 text-amber-100 text-xs font-medium whitespace-nowrap"
                >
                  Refresh Status
                </button>
              </div>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">
                    Welcome, {profile?.name || 'Customer'}
                  </h1>
                  <p className="text-sm text-slate-400 mt-0.5">
                    Manage your wallet balance, residential VPS deployments, and support inquiries.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('add-funds')}
                    className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold whitespace-nowrap"
                  >
                    Add Funds
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('buy-vps')}
                    className="px-4 py-2 rounded-lg dc-btn-ghost text-sm font-medium whitespace-nowrap"
                  >
                    Buy VPS
                  </button>
                </div>
              </div>

              {/* Wallet Balance Strip */}
              <div className="dc-glass-elevated dc-neon-border dc-light-reflection rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative z-10 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/20 via-blue-500/20 to-violet-500/20 border border-cyan-400/40 shadow-[0_0_18px_-4px_rgba(34,211,238,0.5)] flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5 text-cyan-300" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Available Wallet Balance</p>
                    <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">
                      {formatCurrency(profile?.walletBalance ?? 0)}
                    </p>
                  </div>
                </div>
                <div className="relative z-10 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('add-funds')}
                    className="px-4 py-2 rounded-lg dc-btn-primary text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                  >
                    Add Wallet Funds
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className="px-4 py-2 rounded-lg dc-btn-ghost text-xs sm:text-sm font-medium whitespace-nowrap"
                  >
                    Ledger History
                  </button>
                </div>
              </div>

              {/* 4-Card KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Active VPS</span>
                    <Server className="w-4 h-4 text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                  </div>
                  <p className="relative z-10 text-3xl font-bold text-white tabular-nums">{activeVpsCount}</p>
                  <p className="relative z-10 text-[11px] font-mono text-emerald-300/90 mt-1.5">Active Nodes</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Total Orders</span>
                    <ShoppingCart className="w-4 h-4 text-violet-400 drop-shadow-[0_0_8px_rgba(167,139,250,0.6)]" />
                  </div>
                  <p className="relative z-10 text-3xl font-bold text-white tabular-nums">{totalOrdersCount}</p>
                  <p className="relative z-10 text-[11px] font-mono text-violet-300/90 mt-1.5">All Deployments</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Pending Orders</span>
                    <HardDrive className="w-4 h-4 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
                  </div>
                  <p className="relative z-10 text-3xl font-bold text-amber-300 tabular-nums">{pendingOrdersCount}</p>
                  <p className="relative z-10 text-[11px] font-mono text-amber-300/90 mt-1.5">Provisioning Queue</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Total Users</span>
                    <Users className="w-4 h-4 text-cyan-400 drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]" />
                  </div>
                  <p className="relative z-10 text-3xl font-bold text-cyan-300 tabular-nums">
                    {manualTotalUsers.toLocaleString()}
                  </p>
                  <p className="relative z-10 text-[11px] font-mono text-cyan-300/90 mt-1.5">Platform Members</p>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { id: 'add-funds' as CustomerTab, label: 'Add Funds', icon: PlusCircle },
                  { id: 'buy-vps' as CustomerTab, label: 'Buy VPS', icon: ShoppingCart },
                  { id: 'my-vps' as CustomerTab, label: 'My VPS', icon: Server },
                  { id: 'transactions' as CustomerTab, label: 'Transaction History', icon: History },
                  { id: 'support' as CustomerTab, label: 'Support', icon: LifeBuoy },
                  { id: 'profile' as CustomerTab, label: 'Profile Settings', icon: Settings },
                ].map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setTab(btn.id)}
                      className="dc-glass hover:border-cyan-400/50 hover:shadow-[0_0_22px_-8px_rgba(34,211,238,0.45)] hover:-translate-y-0.5 rounded-xl p-4 text-left transition-all flex flex-col gap-2"
                    >
                      <Icon className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-semibold text-slate-200">{btn.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Recent Transactions */}
              <div className="dc-glass rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-white">Recent Transactions</h2>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1 transition-colors"
                  >
                    View all
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {transactions.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    No wallet transactions yet. Add funds to get started.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                          <th className="pb-2.5 font-medium">Transaction ID</th>
                          <th className="pb-2.5 font-medium">Type</th>
                          <th className="pb-2.5 font-medium">Reference</th>
                          <th className="pb-2.5 font-medium text-right">Amount</th>
                          <th className="pb-2.5 font-medium text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-900/40">
                        {transactions.slice(0, 5).map((tx) => (
                          <tr key={tx.id} className="hover:bg-blue-950/25 transition-colors">
                            <td className="py-3 font-mono text-xs text-slate-300">{tx.id}</td>
                            <td className="py-3 text-slate-200 capitalize">{tx.type.replace('_', ' ')}</td>
                            <td className="py-3 text-slate-400 max-w-[220px] truncate">{tx.reference}</td>
                            <td
                              className={`py-3 text-right font-mono tabular-nums font-medium ${
                                tx.direction === 'credit' ? 'text-emerald-400' : 'text-slate-200'
                              }`}
                            >
                              {tx.direction === 'credit' ? '+' : '-'}
                              {formatCurrency(tx.amount)}
                            </td>
                            <td className="py-3 text-right text-xs text-slate-400">
                              {formatTimestamp(tx.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ADD FUNDS TAB */}
          {tab === 'add-funds' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">Add Wallet Funds</h1>
                <p className="text-sm text-slate-400 mt-1">
                  Wallet funding is required before purchasing, renewing, or upgrading any VPS. All requests undergo verification before crediting.
                </p>
              </div>

              {siteSettings?.sandboxModeNotice && (
                <div className="rounded-xl border border-cyan-400/35 bg-blue-500/10 px-4 py-3 text-sm text-cyan-100 shadow-[0_0_18px_-10px_rgba(34,211,238,0.45)]">
                  {siteSettings.sandboxModeNotice}
                </div>
              )}

              {paymentMethods.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center">
                  <CreditCard className="w-8 h-8 text-cyan-400/70 mx-auto mb-3" />
                  <h2 className="text-base font-semibold text-white">No Active Payment Methods</h2>
                  <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
                    An administrator must activate at least one payment method in the Admin Panel before deposits can be submitted.
                  </p>
                </div>
              ) : (
                <div className="grid lg:grid-cols-12 gap-6">
                  <form onSubmit={handleDepositSubmit} className="lg:col-span-7 dc-glass dc-neon-border rounded-xl p-6 space-y-5">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-2">
                        Select Payment Method
                      </label>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {paymentMethods.map((method) => {
                          const selected = selectedMethod?.id === method.id;
                          return (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => setSelectedMethodId(method.id)}
                              className={`p-3.5 rounded-xl border text-left transition-all flex items-center gap-3 ${
                                selected
                                  ? 'dc-rgb-selected'
                                  : 'border-blue-900/60 bg-[#040814]/85 hover:border-cyan-400/45'
                              }`}
                            >
                              <div className="w-10 h-10 rounded-lg bg-[#070E22] border border-blue-900/60 overflow-hidden shrink-0 flex items-center justify-center">
                                {method.logoUrl ? (
                                  <img
                                    src={method.logoUrl}
                                    alt={method.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-contain p-1"
                                  />
                                ) : (
                                  <CreditCard className="w-5 h-5 text-cyan-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-white truncate">{method.name}</p>
                                <p className="text-xs text-slate-400 tabular-nums">
                                  ${method.minDeposit} – ${method.maxDeposit}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {selectedMethod && (
                      <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 p-4 space-y-1.5">
                        <p className="text-xs font-semibold text-cyan-300">
                          Payment Instructions · {selectedMethod.name}
                          {selectedMethod.isDemo ? ' (Sandbox)' : ''}
                        </p>
                        <p className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
                          {selectedMethod.instructions}
                        </p>
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="dep-amount">
                          Amount (USD)
                        </label>
                        <input
                          id="dep-amount"
                          type="number"
                          step="0.01"
                          min={selectedMethod?.minDeposit || 1}
                          max={selectedMethod?.maxDeposit || 100000}
                          required
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="dep-ref">
                          Payment Reference / TxID
                        </label>
                        <input
                          id="dep-ref"
                          type="text"
                          required
                          minLength={3}
                          maxLength={120}
                          value={depositRef}
                          onChange={(e) => setDepositRef(e.target.value)}
                          placeholder="e.g. DEMO-TXN-90412"
                          className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="dep-notes">
                        Optional Verification Note
                      </label>
                      <input
                        id="dep-notes"
                        type="text"
                        maxLength={500}
                        value={depositNotes}
                        onChange={(e) => setDepositNotes(e.target.value)}
                        placeholder="Sender handle or sandbox test details"
                        className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingDeposit}
                      className="w-full py-2.5 px-4 rounded-lg dc-btn-primary disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      {submittingDeposit && <Loader2 className="w-4 h-4 animate-spin" />}
                      Submit Payment Request
                    </button>
                  </form>

                  <div className="lg:col-span-5 dc-glass rounded-xl p-6">
                    <h2 className="text-base font-semibold text-white mb-4">Payment Request Status</h2>
                    {deposits.length === 0 ? (
                      <p className="text-sm text-slate-400 py-8 text-center">No deposit requests submitted yet.</p>
                    ) : (
                      <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                        {deposits.map((dep) => (
                          <div
                            key={dep.id}
                            className="rounded-xl bg-[#040814]/85 border border-blue-900/60 p-3.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white tabular-nums">
                                {formatCurrency(dep.amount)}
                              </span>
                              <span
                                className={`text-xs font-medium capitalize ${
                                  dep.status === 'approved'
                                    ? 'text-emerald-400'
                                    : dep.status === 'rejected'
                                    ? 'text-red-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {dep.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">
                              {dep.paymentMethodName} · <span className="font-mono">{dep.reference}</span>
                            </p>
                            {dep.adminNote && (
                              <p className="text-xs text-slate-300 pt-1 border-t border-blue-900/50">
                                Admin: {dep.adminNote}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500">{formatTimestamp(dep.createdAt)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BUY VPS TAB */}
          {tab === 'buy-vps' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Deploy Residential VPS / RDP</h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Select a service category, duration, and verified USA metro location. Orders are funded from your wallet.
                  </p>
                </div>
                <div className="text-sm text-slate-300">
                  Wallet: <span className="font-mono font-bold text-cyan-300 tabular-nums">{formatCurrency(profile?.walletBalance ?? 0)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <div className="inline-flex p-1 rounded-xl bg-[#040814]/90 border border-blue-900/60">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setBuyCategory(cat);
                        setSelectedPkgId('');
                      }}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                        buyCategory === cat ? 'dc-btn-primary text-white' : 'text-slate-400 hover:text-cyan-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="inline-flex p-1 rounded-xl bg-[#040814]/90 border border-blue-900/60">
                  {DURATIONS.map((dur) => (
                    <button
                      key={dur.days}
                      type="button"
                      onClick={() => {
                        setBuyDuration(dur.days);
                        setSelectedPkgId('');
                      }}
                      className={`px-3 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                        buyDuration === dur.days ? 'dc-btn-purple text-white' : 'text-slate-400 hover:text-violet-200'
                      }`}
                    >
                      {dur.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBuyPackages.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center text-slate-400">
                  No active packages found for {buyCategory} ({buyDuration} Days).
                </div>
              ) : (
                <div className="grid md:grid-cols-3 gap-5">
                  {filteredBuyPackages.map((pkg) => {
                    const isSelected = selectedPackage?.id === pkg.id;
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => setSelectedPkgId(pkg.id)}
                        className={`text-left rounded-xl p-5 border transition-all ${
                          isSelected
                            ? 'dc-rgb-selected dc-light-reflection'
                            : 'dc-glass hover:border-cyan-400/45'
                        }`}
                      >
                        <div className="relative z-10">
                          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                            <span className="text-cyan-300 font-medium">{pkg.tier}</span>
                            <span>{pkg.durationLabel}</span>
                          </div>
                          <h3 className="text-lg font-bold text-white mb-1">{pkg.name}</h3>
                          <p className="text-2xl font-bold text-white tabular-nums mb-4">
                            {formatCurrency(pkg.priceUsd)}
                          </p>
                          <div className="space-y-1.5 text-xs text-slate-300">
                            <p>CPU: {pkg.cpu}</p>
                            <p>RAM: {pkg.ram}</p>
                            <p>Storage: {pkg.storage}</p>
                            <p>Bandwidth: {pkg.bandwidth}</p>
                            <p className="truncate">OS: {pkg.operatingSystem}</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedPackage && (
                <div className="dc-glass-elevated dc-neon-border rounded-xl p-6 grid lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 space-y-4">
                    <h2 className="text-base font-semibold text-white">Configure Location &amp; Provisioning Notes</h2>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="buy-loc">
                        Verified USA Residential Location
                      </label>
                      <select
                        id="buy-loc"
                        value={selectedLocationId}
                        onChange={(e) => setSelectedLocationId(e.target.value)}
                        className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                      >
                        {eligibleLocations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.city}, {loc.state} ({loc.regionCode}) — {loc.ispType}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="buy-notes">
                        Provisioning Instructions (Optional)
                      </label>
                      <textarea
                        id="buy-notes"
                        rows={2}
                        maxLength={500}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Preferred Linux distro, hostname, or RDP timezone"
                        className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-xl bg-[#040814]/85 border border-blue-900/60 p-5 space-y-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-400">Selected Package</span>
                      <span className="font-semibold text-white">{selectedPackage.name}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-400">Duration</span>
                      <span className="text-slate-200">{selectedPackage.durationLabel}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm border-t border-blue-900/50 pt-3">
                      <span className="text-slate-300 font-medium">Total Wallet Charge</span>
                      <span className="text-xl font-bold text-cyan-300 tabular-nums">
                        {formatCurrency(selectedPackage.priceUsd)}
                      </span>
                    </div>

                    {(profile?.walletBalance ?? 0) < selectedPackage.priceUsd ? (
                      <div className="space-y-3">
                        <p className="text-xs text-amber-300">
                          Insufficient wallet balance. Add at least{' '}
                          {formatCurrency(selectedPackage.priceUsd - (profile?.walletBalance ?? 0))} to order this node.
                        </p>
                        <button
                          type="button"
                          onClick={() => setTab('add-funds')}
                          className="w-full py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold transition-colors"
                        >
                          Add Funds to Wallet
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={submittingOrder || eligibleLocations.length === 0}
                        onClick={handlePurchaseVps}
                        className="w-full py-2.5 px-4 rounded-lg dc-btn-primary disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        {submittingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
                        Pay with Wallet &amp; Place Order
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MY VPS TAB */}
          {tab === 'my-vps' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">My VPS &amp; RDP Instances</h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Access delivered connection credentials, track manual provisioning orders, or request renewals and upgrades.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('buy-vps')}
                  className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold whitespace-nowrap"
                >
                  Deploy New VPS
                </button>
              </div>

              {vpsList.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center">
                  <Server className="w-8 h-8 text-cyan-400/70 mx-auto mb-3" />
                  <h2 className="text-base font-semibold text-white">No Delivered VPS Instances Yet</h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Once an administrator completes manual provisioning for your order, your credentials will appear here.
                  </p>
                </div>
              ) : (
                <div className="grid gap-5">
                  {vpsList.map((vps) => {
                    const revealed = !!revealedIds[vps.id];
                    return (
                      <div key={vps.id} className="dc-glass-elevated dc-neon-border dc-light-reflection rounded-xl p-6 space-y-5">
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-blue-900/60 pb-4">
                          <div>
                            <div className="flex items-center gap-2.5">
                              <h2 className="text-lg font-bold text-white">{vps.vpsName}</h2>
                              <span
                                className={`text-xs font-medium capitalize ${
                                  vps.status === 'active'
                                    ? 'text-emerald-400'
                                    : vps.status === 'expiring_soon'
                                    ? 'text-amber-400'
                                    : 'text-red-400'
                                }`}
                              >
                                · {vps.status.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">
                              {vps.category} · {vps.operatingSystem} · {vps.locationName}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const defaultPkg =
                                  packages.find((p) => p.category === vps.category) || packages[0];
                                setModalPackageId(defaultPkg?.id || '');
                                setActionModal({ mode: 'renewal', vps });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-cyan-400/35 text-cyan-200 text-xs font-medium transition-colors"
                            >
                              Request Renewal
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const defaultPkg =
                                  packages.find((p) => p.category === vps.category && p.tier === 'Premium') ||
                                  packages[0];
                                setModalPackageId(defaultPkg?.id || '');
                                setActionModal({ mode: 'upgrade', vps });
                              }}
                              className="px-3 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/35 text-violet-200 text-xs font-medium transition-colors"
                            >
                              Request Upgrade
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTicketVpsId(vps.id);
                                setTicketSubject(`Support for ${vps.vpsName} (${vps.ipAddress})`);
                                setTab('support');
                              }}
                              className="px-3 py-1.5 rounded-lg dc-btn-ghost text-xs font-medium"
                            >
                              Contact Support
                            </button>
                          </div>
                        </div>

                        <div className="relative z-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                          <div className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-400/40 p-3 transition-colors">
                            <p className="text-xs text-slate-400 mb-1">IP Address</p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-cyan-200">{vps.ipAddress}</span>
                              <button
                                type="button"
                                onClick={() => copyValue(`${vps.id}-ip`, vps.ipAddress)}
                                className="text-slate-400 hover:text-cyan-300"
                                aria-label="Copy IP"
                              >
                                {copiedKey === `${vps.id}-ip` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-400/40 p-3 transition-colors">
                            <p className="text-xs text-slate-400 mb-1">Username · Port</p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-white truncate">
                                {vps.username} · {vps.port}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyValue(`${vps.id}-user`, vps.username)}
                                className="text-slate-400 hover:text-cyan-300"
                                aria-label="Copy username"
                              >
                                {copiedKey === `${vps.id}-user` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-400/40 p-3 transition-colors">
                            <p className="text-xs text-slate-400 mb-1">Password</p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-white truncate">
                                {revealed ? vps.password : '••••••••••••'}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [vps.id]: !prev[vps.id] }))
                                  }
                                  className="text-slate-400 hover:text-cyan-300"
                                  aria-label={revealed ? 'Hide password' : 'Reveal password'}
                                >
                                  {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyValue(`${vps.id}-pw`, vps.password)}
                                  className="text-slate-400 hover:text-cyan-300"
                                  aria-label="Copy password"
                                >
                                  {copiedKey === `${vps.id}-pw` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-400/40 p-3 transition-colors">
                            <p className="text-xs text-slate-400 mb-1">Active Term</p>
                            <p className="font-mono text-xs text-slate-200">
                              {vps.startDate} → {vps.expiryDate}
                            </p>
                          </div>
                        </div>

                        <div className="relative z-10 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-400">
                          <span>CPU: {vps.cpu}</span>
                          <span>RAM: {vps.ram}</span>
                          <span>Storage: {vps.storage}</span>
                          <span>Bandwidth: {vps.bandwidth}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Order Queue */}
              <div className="dc-glass rounded-xl p-5">
                <h2 className="text-base font-semibold text-white mb-4">Order Provisioning Queue</h2>
                {orders.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">No orders placed yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                          <th className="pb-2.5 font-medium">Order ID</th>
                          <th className="pb-2.5 font-medium">Package</th>
                          <th className="pb-2.5 font-medium">Type</th>
                          <th className="pb-2.5 font-medium">Location</th>
                          <th className="pb-2.5 font-medium">Status</th>
                          <th className="pb-2.5 font-medium text-right">Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-900/40">
                        {orders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-blue-950/25 transition-colors">
                            <td className="py-3 font-mono text-xs text-slate-300">{ord.id}</td>
                            <td className="py-3 text-white">{ord.packageName}</td>
                            <td className="py-3 text-slate-300 capitalize">{ord.orderType}</td>
                            <td className="py-3 text-slate-300">{ord.locationName}</td>
                            <td
                              className={`py-3 text-xs font-medium capitalize ${
                                ord.status === 'delivered'
                                  ? 'text-emerald-400'
                                  : ord.status === 'cancelled'
                                  ? 'text-red-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              {ord.status}
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums text-white">
                              {formatCurrency(ord.priceUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TRANSACTION HISTORY TAB */}
          {tab === 'transactions' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Transaction History</h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Immutable financial ledger for all wallet deposits, VPS orders, renewals, upgrades, and refunds.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    value={txTypeFilter}
                    onChange={(e) => setTxTypeFilter(e.target.value)}
                    className="rounded-lg dc-input px-3 py-2 text-xs"
                  >
                    <option value="all">All Types</option>
                    <option value="deposit">Deposits</option>
                    <option value="vps_purchase">VPS Purchases</option>
                    <option value="vps_renewal">Renewals</option>
                    <option value="vps_upgrade">Upgrades</option>
                    <option value="refund">Refunds</option>
                  </select>
                  <button
                    type="button"
                    onClick={exportTransactionsCsv}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg dc-btn-ghost text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                {filteredTransactions.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">No matching transaction records.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                        <th className="pb-2.5 font-medium">Transaction ID</th>
                        <th className="pb-2.5 font-medium">Type</th>
                        <th className="pb-2.5 font-medium">Reference</th>
                        <th className="pb-2.5 font-medium">Status</th>
                        <th className="pb-2.5 font-medium text-right">Amount</th>
                        <th className="pb-2.5 font-medium text-right">Balance After</th>
                        <th className="pb-2.5 font-medium text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-900/40">
                      {filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-blue-950/25 transition-colors">
                          <td className="py-3 font-mono text-xs text-slate-300">{tx.id}</td>
                          <td className="py-3 text-white capitalize">{tx.type.replace('_', ' ')}</td>
                          <td className="py-3 text-slate-400 max-w-[240px] truncate">{tx.reference}</td>
                          <td className="py-3 text-xs text-emerald-400 capitalize">{tx.status}</td>
                          <td
                            className={`py-3 text-right font-mono tabular-nums font-medium ${
                              tx.direction === 'credit' ? 'text-emerald-400' : 'text-slate-200'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-slate-300">
                            {formatCurrency(tx.balanceAfter)}
                          </td>
                          <td className="py-3 text-right text-xs text-slate-400">
                            {formatTimestamp(tx.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* SUPPORT TAB */}
          {tab === 'support' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">Support Desk</h1>
                <p className="text-sm text-slate-400 mt-1">
                  Open a ticket for provisioning updates, network routing, or billing verification.
                </p>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <form onSubmit={handleCreateTicket} className="lg:col-span-5 dc-glass dc-neon-border rounded-xl p-6 space-y-4">
                  <h2 className="text-base font-semibold text-white">New Support Ticket</h2>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="tkt-subj">
                      Subject
                    </label>
                    <input
                      id="tkt-subj"
                      type="text"
                      required
                      maxLength={160}
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      placeholder="Need OS reinstall or port check"
                      className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="tkt-cat">
                        Category
                      </label>
                      <select
                        id="tkt-cat"
                        value={ticketCategory}
                        onChange={(e) => setTicketCategory(e.target.value as TicketCategory)}
                        className="w-full rounded-lg dc-input px-3 py-2.5 text-sm"
                      >
                        <option value="technical">Technical</option>
                        <option value="provisioning">Provisioning</option>
                        <option value="billing">Billing</option>
                        <option value="upgrade">Upgrade</option>
                        <option value="general">General</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="tkt-vps">
                        Related VPS
                      </label>
                      <select
                        id="tkt-vps"
                        value={ticketVpsId}
                        onChange={(e) => setTicketVpsId(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2.5 text-sm"
                      >
                        <option value="">None</option>
                        {vpsList.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.vpsName} ({v.ipAddress})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="tkt-msg">
                      Message
                    </label>
                    <textarea
                      id="tkt-msg"
                      rows={4}
                      required
                      maxLength={3000}
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      placeholder="Describe your request clearly..."
                      className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingTicket}
                    className="w-full py-2.5 px-4 rounded-lg dc-btn-primary disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    {submittingTicket && <Loader2 className="w-4 h-4 animate-spin" />}
                    Submit Ticket
                  </button>
                </form>

                <div className="lg:col-span-7 dc-glass rounded-xl p-6 space-y-4">
                  <h2 className="text-base font-semibold text-white">Your Tickets</h2>
                  {tickets.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center">No support tickets yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {tickets.map((tkt) => (
                        <div key={tkt.id} className="rounded-xl bg-[#040814]/85 border border-blue-900/60 p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-semibold text-white">{tkt.subject}</h3>
                              <p className="text-xs text-slate-400 capitalize">
                                {tkt.category} · {formatTimestamp(tkt.createdAt)}
                              </p>
                            </div>
                            <span
                              className={`text-xs font-medium capitalize ${
                                tkt.status === 'resolved' || tkt.status === 'closed'
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              {tkt.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-sm text-slate-300 whitespace-pre-line">{tkt.message}</p>
                          {tkt.adminReply && (
                            <div className="rounded-lg bg-blue-950/35 border border-cyan-400/25 p-3 text-sm text-blue-100">
                              <p className="text-xs font-semibold text-cyan-300 mb-1">Administrator Response</p>
                              <p className="whitespace-pre-line">{tkt.adminReply}</p>
                            </div>
                          )}
                          {tkt.status !== 'closed' && (
                            <div className="pt-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  closeTicketByCustomer(tkt.id)
                                    .then(() => {
                                      notify('Ticket closed.', 'info');
                                      loadAll();
                                    })
                                    .catch((e) => notify(e.message, 'error'))
                                }
                                className="text-xs text-slate-400 hover:text-cyan-300 transition-colors"
                              >
                                Mark as Closed
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PROFILE SETTINGS TAB */}
          {tab === 'profile' && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">Profile Settings</h1>
                <p className="text-sm text-slate-400 mt-1">Manage your account contact details and verification status.</p>
              </div>

              <form onSubmit={handleSaveProfile} className="dc-glass dc-neon-border rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-3 pb-4 border-b border-blue-900/50">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-400/35 flex items-center justify-center text-cyan-300">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">{profile?.email}</p>
                    <p className="text-xs text-slate-400">
                      Role: {profile?.role} · Status: {profile?.status}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="prof-name">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    maxLength={100}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="prof-phone">
                      Phone (Optional)
                    </label>
                    <input
                      id="prof-phone"
                      type="text"
                      maxLength={40}
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="prof-company">
                      Company (Optional)
                    </label>
                    <input
                      id="prof-company"
                      type="text"
                      maxLength={100}
                      value={profileCompany}
                      onChange={(e) => setProfileCompany(e.target.value)}
                      className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={onGoHome}
                    className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-300 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Return to Homepage
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold flex items-center gap-2"
                  >
                    {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Renewal / Upgrade Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmVpsAction}
            className="dc-glass-elevated dc-neon-border max-w-md w-full rounded-2xl p-6 space-y-4 relative overflow-hidden"
          >
            <div className="dc-neon-line absolute inset-x-0 top-0" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-blue-900/50 pb-3">
              <h3 className="text-lg font-bold text-white">
                {actionModal.mode === 'renewal' ? 'Request VPS Renewal' : 'Request VPS Upgrade'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="text-slate-400 hover:text-cyan-300 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Target Node: <span className="text-white font-medium">{actionModal.vps.vpsName}</span> (
              <span className="font-mono text-cyan-300">{actionModal.vps.ipAddress}</span>)
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Select {actionModal.mode === 'renewal' ? 'Renewal Term Package' : 'Upgrade Tier Package'}
              </label>
              <select
                value={modalPackageId}
                onChange={(e) => setModalPackageId(e.target.value)}
                className="w-full rounded-lg dc-input px-3 py-2.5 text-sm"
              >
                {packages
                  .filter((p) => p.category === actionModal.vps.category)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.durationLabel}) — {formatCurrency(p.priceUsd)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
              <span>Available Wallet Balance</span>
              <span className="font-mono text-cyan-300 font-semibold tabular-nums">
                {formatCurrency(profile?.walletBalance ?? 0)}
              </span>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-lg dc-btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingVpsAction}
                className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold flex items-center gap-2"
              >
                {submittingVpsAction && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm &amp; Pay via Wallet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
