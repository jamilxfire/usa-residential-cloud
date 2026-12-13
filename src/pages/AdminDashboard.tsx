import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  CreditCard,
  Download,
  Edit3,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Shield,
  ShoppingBag,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { DEFAULT_SANDBOX_LOGO_SVG, DEFAULT_SITE_SETTINGS } from '../lib/catalogSeed';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  approveOrRejectDeposit,
  bootstrapCatalogIfNeeded,
  DEFAULT_DASHBOARD_STATS,
  deleteLocationAdmin,
  deletePackageAdmin,
  deletePaymentMethodAdmin,
  deliverVpsOrder,
  fetchAdminDashboardCollections,
  fetchDashboardStatsConfig,
  fetchSiteSettings,
  formatCurrency,
  formatTimestamp,
  makeId,
  reorderPaymentMethodsAdmin,
  replyToTicketAdmin,
  saveLocationAdmin,
  saveManualTotalUsersConfig,
  savePackageAdmin,
  savePaymentMethodAdmin,
  saveSiteSettings,
  toggleUserAdminRole,
  updateOrderStatusAdmin,
  updateUserStatusAdmin,
  updateVpsInstanceAdmin,
  uploadPaymentMethodLogo,
} from '../lib/dbService';
import type {
  AuditLog,
  DashboardStatsConfig,
  DepositRequest,
  DurationDays,
  LocationNode,
  PackageTier,
  PaymentMethod,
  RecordStatus,
  ServiceCategory,
  SiteSettings,
  SupportTicket,
  TicketStatus,
  UserProfile,
  VpsInstance,
  VpsOrder,
  VpsPackage,
  VpsStatus,
  WalletTransaction,
} from '../types';

type AdminTab =
  | 'overview'
  | 'total-users'
  | 'users'
  | 'packages'
  | 'locations'
  | 'orders'
  | 'delivery'
  | 'payment-methods'
  | 'deposits'
  | 'transactions'
  | 'tickets'
  | 'reports'
  | 'settings';

interface AdminDashboardProps {
  onGoHome: () => void;
  onGoCustomerView: () => void;
}

function isVpsCurrentlyActive(v: VpsInstance): boolean {
  if (v.status !== 'active' && v.status !== 'expiring_soon') return false;
  if (!v.expiryDate) return true;
  const parsed = Date.parse(`${v.expiryDate}T23:59:59Z`);
  if (Number.isNaN(parsed)) return true;
  return parsed >= Date.now();
}

export function AdminDashboard({ onGoHome, onGoCustomerView }: AdminDashboardProps) {
  const { firebaseUser, profile, isAdmin, logout } = useAuth();
  const { notify } = useToast();

  const isAuthorizedAdmin =
    isAdmin &&
    !!firebaseUser?.emailVerified &&
    firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
    profile?.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [packages, setPackages] = useState<VpsPackage[]>([]);
  const [locations, setLocations] = useState<LocationNode[]>([]);
  const [orders, setOrders] = useState<VpsOrder[]>([]);
  const [vpsInstances, setVpsInstances] = useState<VpsInstance[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [siteSettings, setSiteSettings] = useState<Omit<SiteSettings, 'updatedAt'>>(DEFAULT_SITE_SETTINGS);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [depositStatusFilter, setDepositStatusFilter] = useState('pending');
  const [txSearch, setTxSearch] = useState('');

  // Package Modal State
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<Omit<VpsPackage, 'updatedAt'>>({
    id: '',
    category: 'Windows VPS',
    tier: 'Starter',
    name: '',
    priceUsd: 39,
    ram: '4 GB DDR5',
    cpu: '2 vCPU EPYC',
    storage: '60 GB NVMe',
    bandwidth: '3 TB Unmetered',
    operatingSystem: 'Windows Server 2022',
    durationDays: 30,
    durationLabel: '30 Days',
    availableLocationIds: [],
    status: 'active',
    sortOrder: 100,
  });

  // Location Modal State
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<Omit<LocationNode, 'updatedAt'>>({
    id: '',
    city: '',
    state: '',
    regionCode: '',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: '',
    latencyTarget: '18 ms',
    status: 'active',
    sortOrder: 10,
  });

  // Payment Method Modal State
  const [pmModalOpen, setPmModalOpen] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [editingPm, setEditingPm] = useState<Omit<PaymentMethod, 'updatedAt'>>({
    id: '',
    name: '',
    type: 'custom',
    logoUrl: DEFAULT_SANDBOX_LOGO_SVG,
    instructions: '',
    minDeposit: 5,
    maxDeposit: 5000,
    isDemo: false,
    status: 'active',
    sortOrder: 10,
  });

  // Manual VPS Delivery Form State
  const [deliveryOrderId, setDeliveryOrderId] = useState('');
  const [delVpsName, setDelVpsName] = useState('');
  const [delOs, setDelOs] = useState('');
  const [delIp, setDelIp] = useState('');
  const [delUser, setDelUser] = useState('Administrator');
  const [delPass, setDelPass] = useState('');
  const [delPort, setDelPort] = useState('3389');
  const [delStartDate, setDelStartDate] = useState('');
  const [delExpiryDate, setDelExpiryDate] = useState('');
  const [delStatus, setDelStatus] = useState<VpsStatus>('active');
  const [submittingDelivery, setSubmittingDelivery] = useState(false);

  // Deposit review note
  const [depositNotes, setDepositNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState('');

  // Ticket reply state
  const [ticketReplies, setTicketReplies] = useState<Record<string, { reply: string; status: TicketStatus }>>({});

  // Settings saving
  const [savingSettings, setSavingSettings] = useState(false);

  // Total Users Management state
  const [statsConfig, setStatsConfig] = useState<Omit<DashboardStatsConfig, 'updatedAt'>>(DEFAULT_DASHBOARD_STATS);
  const [editingTotalUsers, setEditingTotalUsers] = useState(false);
  const [totalUsersInput, setTotalUsersInput] = useState<string>('0');
  const [savingTotalUsers, setSavingTotalUsers] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isAuthorizedAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [data, site, dashStats] = await Promise.all([
        fetchAdminDashboardCollections(),
        fetchSiteSettings().catch(() => null),
        fetchDashboardStatsConfig().catch(() => null),
      ]);
      setUsers(data.users);
      setPackages(data.packages);
      setLocations(data.locations);
      setOrders(data.orders);
      setVpsInstances(data.vpsInstances);
      setDeposits(data.deposits);
      setPaymentMethods(data.paymentMethods);
      setTransactions(data.transactions);
      setTickets(data.tickets);
      setAuditLogs(data.auditLogs);
      if (site) setSiteSettings(site);
      if (dashStats) setStatsConfig(dashStats);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load admin records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedAdmin, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Real-time listeners for automatic VPS/order statistics and Total Users display config
  useEffect(() => {
    if (!isAuthorizedAdmin) return;

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        setOrders(snap.docs.map((d) => d.data() as VpsOrder));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const unsubVps = onSnapshot(
      query(collection(db, 'vpsInstances'), orderBy('createdAt', 'desc')),
      (snap) => {
        setVpsInstances(snap.docs.map((d) => d.data() as VpsInstance));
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
            });
          }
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
  }, [isAuthorizedAdmin]);

  function generateStrongPassword(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    let out = '';
    for (let i = 0; i < 16; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function prepareDeliveryForOrder(order: VpsOrder) {
    const start = new Date();
    const expiry = new Date(start.getTime() + order.durationDays * 86400000);
    const existingVps = order.targetVpsId
      ? vpsInstances.find((v) => v.id === order.targetVpsId)
      : undefined;

    setDeliveryOrderId(order.id);
    setDelVpsName(
      existingVps?.vpsName ||
        `${order.locationName.split(',')[0].toLowerCase().replace(/\s+/g, '-')}-${order.tier.toLowerCase()}-${order.id.slice(-4)}`
    );
    setDelOs(order.operatingSystem);
    setDelIp(existingVps?.ipAddress || '');
    setDelUser(
      existingVps?.username || (order.category === 'Linux VPS' ? 'root' : 'Administrator')
    );
    setDelPass(existingVps?.password || generateStrongPassword());
    setDelPort(existingVps?.port || (order.category === 'Linux VPS' ? '22' : '3389'));
    setDelStartDate(start.toISOString().slice(0, 10));
    setDelExpiryDate(expiry.toISOString().slice(0, 10));
    setDelStatus('active');
    setTab('delivery');
  }

  const deliverableOrders = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'provisioning'),
    [orders]
  );

  const selectedDeliveryOrder = useMemo(
    () => orders.find((o) => o.id === deliveryOrderId) || deliverableOrders[0] || null,
    [orders, deliveryOrderId, deliverableOrders]
  );

  useEffect(() => {
    if (selectedDeliveryOrder && !delVpsName && tab === 'delivery') {
      prepareDeliveryForOrder(selectedDeliveryOrder);
    }
  }, [selectedDeliveryOrder, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Metrics
  const approvedDepositTotal = useMemo(
    () =>
      deposits
        .filter((d) => d.status === 'approved')
        .reduce((sum, d) => sum + d.amount, 0),
    [deposits]
  );

  const vpsRevenueTotal = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + o.priceUsd, 0),
    [orders]
  );

  const pendingDepositsCount = useMemo(
    () => deposits.filter((d) => d.status === 'pending').length,
    [deposits]
  );

  const autoActiveVpsCount = useMemo(
    () => vpsInstances.filter(isVpsCurrentlyActive).length,
    [vpsInstances]
  );

  const autoTotalOrdersCount = orders.length;

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'provisioning').length,
    [orders]
  );

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    [tickets]
  );

  function startEditTotalUsers() {
    setTotalUsersInput(String(statsConfig.manualTotalUsers));
    setEditingTotalUsers(true);
  }

  function cancelEditTotalUsers() {
    setEditingTotalUsers(false);
    setTotalUsersInput(String(statsConfig.manualTotalUsers));
  }

  async function handleSaveTotalUsers(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const parsed = Number(totalUsersInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
      notify('Enter a valid non-negative integer between 0 and 100,000,000.', 'error');
      return;
    }
    const cleanInt = Math.floor(parsed);
    setSavingTotalUsers(true);
    try {
      const saved = await saveManualTotalUsersConfig(cleanInt);
      setStatsConfig({
        manualTotalUsers: saved.manualTotalUsers,
        updatedBy: saved.updatedBy,
      });
      setEditingTotalUsers(false);
      notify(`Total Users updated to ${cleanInt.toLocaleString()} across dashboards.`, 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save Total Users value.', 'error');
    } finally {
      setSavingTotalUsers(false);
    }
  }

  // Handlers
  async function handleSavePackage(e: React.FormEvent) {
    e.preventDefault();
    try {
      const id = editingPkg.id || makeId('pkg');
      const durLabel = `${editingPkg.durationDays} ${editingPkg.durationDays === 1 ? 'Day' : 'Days'}`;
      await savePackageAdmin({
        ...editingPkg,
        id,
        durationLabel: durLabel,
      });
      notify('VPS package saved.', 'success');
      setPkgModalOpen(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save package.', 'error');
    }
  }

  async function handleSaveLocation(e: React.FormEvent) {
    e.preventDefault();
    try {
      const id = editingLoc.id || makeId('loc');
      await saveLocationAdmin({ ...editingLoc, id });
      notify('Location saved.', 'success');
      setLocModalOpen(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save location.', 'error');
    }
  }

  async function handleLogoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const id = editingPm.id || makeId('pm');
      const url = await uploadPaymentMethodLogo(file, id);
      setEditingPm((prev) => ({ ...prev, id, logoUrl: url }));
      notify('Payment logo uploaded.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSavePaymentMethod(e: React.FormEvent) {
    e.preventDefault();
    try {
      const id = editingPm.id || makeId('pm');
      await savePaymentMethodAdmin({ ...editingPm, id });
      notify('Payment method saved.', 'success');
      setPmModalOpen(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save payment method.', 'error');
    }
  }

  async function handleMovePaymentMethod(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= paymentMethods.length) return;
    const copy = [...paymentMethods];
    const [item] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, item);
    try {
      await reorderPaymentMethodsAdmin(copy);
      notify('Payment method order updated.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to reorder methods.', 'error');
    }
  }

  async function handleDepositDecision(req: DepositRequest, decision: 'approved' | 'rejected') {
    setProcessingId(req.id);
    try {
      await approveOrRejectDeposit({
        requestId: req.id,
        decision,
        adminNote: depositNotes[req.id] || '',
      });
      notify(
        decision === 'approved'
          ? `Approved deposit and credited ${formatCurrency(req.amount)} to ${req.userEmail}.`
          : `Rejected deposit request ${req.id}.`,
        decision === 'approved' ? 'success' : 'info'
      );
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to process deposit.', 'error');
    } finally {
      setProcessingId('');
    }
  }

  async function handleDeliverVps(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDeliveryOrder) {
      notify('Select an order to deliver.', 'error');
      return;
    }
    const pkg = packages.find((p) => p.id === selectedDeliveryOrder.packageId);
    setSubmittingDelivery(true);
    try {
      await deliverVpsOrder({
        order: selectedDeliveryOrder,
        vpsName: delVpsName,
        operatingSystem: delOs,
        ipAddress: delIp,
        username: delUser,
        password: delPass,
        port: delPort,
        startDate: delStartDate,
        expiryDate: delExpiryDate,
        status: delStatus,
        ram: pkg?.ram || '4 GB DDR5',
        cpu: pkg?.cpu || '2 vCPU EPYC',
        storage: pkg?.storage || '60 GB NVMe',
        bandwidth: pkg?.bandwidth || 'Unmetered',
      });
      notify(`Delivered VPS credentials to ${selectedDeliveryOrder.userEmail}.`, 'success');
      setDeliveryOrderId('');
      setDelVpsName('');
      setDelIp('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delivery failed.', 'error');
    } finally {
      setSubmittingDelivery(false);
    }
  }

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'total-users', label: 'Total Users Management', icon: UserCheck },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'packages', label: 'VPS Packages', icon: Package },
    { id: 'locations', label: 'VPS Locations', icon: MapPin },
    { id: 'orders', label: 'VPS Orders', icon: ShoppingBag, badge: pendingOrdersCount || undefined },
    { id: 'delivery', label: 'Manual VPS Delivery', icon: Server },
    { id: 'payment-methods', label: 'Payment Methods', icon: CreditCard },
    { id: 'deposits', label: 'Add Fund Requests', icon: Wallet, badge: pendingDepositsCount || undefined },
    { id: 'transactions', label: 'Wallet Transactions', icon: History },
    { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy, badge: openTicketsCount || undefined },
    { id: 'reports', label: 'Reports & Audit', icon: BarChart3 },
    { id: 'settings', label: 'Website Settings', icon: Settings },
  ];

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  const filteredDeposits = useMemo(() => {
    if (depositStatusFilter === 'all') return deposits;
    return deposits.filter((d) => d.status === depositStatusFilter);
  }, [deposits, depositStatusFilter]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.userEmail.toLowerCase().includes(q) ||
        t.reference.toLowerCase().includes(q)
    );
  }, [transactions, txSearch]);

  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-transparent text-slate-100 flex items-center justify-center p-6">
        <div className="dc-glass-elevated dc-neon-border dc-light-reflection max-w-md w-full rounded-2xl p-8 text-center space-y-4">
          <div className="dc-neon-line absolute inset-x-0 top-0" />
          <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto text-red-300 shadow-[0_0_24px_-6px_rgba(239,68,68,0.55)]">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-white">Administrator Access Restricted</h1>
          <p className="text-sm text-slate-400">
            This control center is strictly reserved for the verified primary administrator account.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={onGoCustomerView}
              className="flex-1 py-2.5 px-4 rounded-lg dc-btn-primary text-white text-sm font-semibold"
            >
              Customer Dashboard
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="flex-1 py-2.5 px-4 rounded-lg dc-btn-ghost text-sm font-medium"
            >
              Homepage
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent text-slate-100 flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-72 shrink-0 flex-col border-r border-blue-900/50 bg-[#040814]/82 backdrop-blur-xl">
        <div className="h-16 px-5 border-b border-blue-900/50 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/20 to-blue-600/20 border border-violet-400/35 flex items-center justify-center shadow-[0_0_16px_-4px_rgba(139,92,246,0.65)] shrink-0">
            <Shield className="w-4 h-4 text-violet-300" />
          </div>
          <span className="text-sm font-bold text-white tracking-tight font-display">
            Admin Control Center
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? 'dc-rgb-selected text-white'
                    : 'text-slate-400 hover:text-cyan-200 hover:bg-blue-950/40'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="text-xs font-mono tabular-nums text-amber-300 shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-blue-900/50 space-y-1.5">
          <button
            type="button"
            onClick={onGoCustomerView}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium dc-btn-ghost text-cyan-200"
          >
            <Users className="w-4 h-4 shrink-0 text-cyan-300" />
            Customer Portal View
          </button>
          <button
            type="button"
            onClick={onGoHome}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-blue-950/40 transition-colors"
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
          <div className="relative w-72 max-w-full bg-[#040814]/92 backdrop-blur-xl border-r border-blue-900/60 flex flex-col p-4 z-10 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-blue-900/50">
              <span className="font-bold text-white font-display">Admin Console</span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="text-slate-400 hover:text-cyan-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all ${
                      tab === item.id ? 'dc-rgb-selected text-white' : 'text-slate-300 hover:bg-blue-950/40'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${tab === item.id ? 'text-cyan-300' : ''}`} />
                      {item.label}
                    </span>
                    {item.badge !== undefined && <span className="font-mono text-xs text-amber-300">{item.badge}</span>}
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-blue-900/50 space-y-1.5">
              <button
                type="button"
                onClick={onGoCustomerView}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs dc-btn-ghost text-cyan-200"
              >
                <Users className="w-4 h-4 text-cyan-300" />
                Customer Portal View
              </button>
              <button
                type="button"
                onClick={() => logout().then(onGoHome)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 dc-btn-ghost"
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
        <header className="relative h-16 border-b border-blue-900/50 bg-[#02040A]/75 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="dc-neon-line absolute inset-x-0 bottom-0" />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg dc-btn-ghost"
              aria-label="Open admin menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-xs text-slate-400">
              Admin Console / <span className="text-cyan-200 font-medium">{navItems.find((n) => n.id === tab)?.label}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="p-2 rounded-lg dc-btn-ghost"
              aria-label="Refresh admin data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-cyan-300' : ''}`} />
            </button>
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-white">{profile?.name}</p>
              <p className="text-[11px] text-violet-300 font-mono">{profile?.email}</p>
            </div>
          </div>
        </header>

        <main key={tab} className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6 dc-panel-enter">
          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Operations Overview</h1>
                  <p className="text-sm text-slate-400 mt-0.5">
                    Automatic live VPS &amp; order counters synchronized with Firestore, alongside manual Total Users display controls.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('total-users')}
                    className="px-4 py-2 rounded-lg dc-btn-purple text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" />
                    Total Users Management
                  </button>
                  {packages.length === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        bootstrapCatalogIfNeeded(true)
                          .then(() => {
                            notify('Default catalog initialized.', 'success');
                            loadAll();
                          })
                          .catch((e) => notify(e.message, 'error'))
                      }
                      className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
                    >
                      Initialize Default Catalog
                    </button>
                  )}
                </div>
              </div>

              {/* Core Automatic + Manual KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Active VPS</span>
                    <Server className="w-4 h-4 text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.65)]" />
                  </div>
                  <p className="text-3xl font-bold text-white tabular-nums">{autoActiveVpsCount}</p>
                  <p className="text-[11px] font-mono text-emerald-300/90 mt-1.5">Automatic · Live DB</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Total Orders</span>
                    <ShoppingBag className="w-4 h-4 text-violet-400 drop-shadow-[0_0_8px_rgba(167,139,250,0.65)]" />
                  </div>
                  <p className="text-3xl font-bold text-white tabular-nums">{autoTotalOrdersCount}</p>
                  <p className="text-[11px] font-mono text-violet-300/90 mt-1.5">Automatic · Live DB</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span>Pending Orders</span>
                    <Activity className="w-4 h-4 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]" />
                  </div>
                  <p className="text-3xl font-bold text-amber-300 tabular-nums">{pendingOrdersCount}</p>
                  <p className="text-[11px] font-mono text-amber-300/90 mt-1.5">Automatic · Queue</p>
                </div>

                <div className="dc-stat-card dc-neon-border rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                      <span>Total Users</span>
                      <UserCheck className="w-4 h-4 text-cyan-400 drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]" />
                    </div>
                    <p className="text-3xl font-bold text-cyan-300 tabular-nums">
                      {statsConfig.manualTotalUsers.toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-[11px] font-mono text-cyan-300/90">Manual Display</span>
                    <button
                      type="button"
                      onClick={() => setTab('total-users')}
                      className="text-[11px] text-cyan-400 hover:text-cyan-200 font-semibold transition-colors"
                    >
                      Edit →
                    </button>
                  </div>
                </div>
              </div>

              {/* Financial & Directory Summary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Approved Deposits</p>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {formatCurrency(approvedDepositTotal)}
                  </p>
                </div>
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Pending Fund Requests</p>
                  <p className="text-2xl font-bold text-amber-300 tabular-nums">{pendingDepositsCount}</p>
                </div>
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Registered DB Accounts</p>
                  <p className="text-2xl font-bold text-white tabular-nums">{users.length}</p>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="dc-glass rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-semibold text-white">Pending Add Fund Requests</h2>
                    <button
                      type="button"
                      onClick={() => setTab('deposits')}
                      className="text-xs text-cyan-400 hover:text-cyan-200 transition-colors"
                    >
                      Manage all
                    </button>
                  </div>
                  {deposits.filter((d) => d.status === 'pending').length === 0 ? (
                    <p className="text-sm text-slate-400 py-6 text-center">No pending deposit requests.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {deposits
                        .filter((d) => d.status === 'pending')
                        .slice(0, 5)
                        .map((dep) => (
                          <div
                            key={dep.id}
                            className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-500/40 p-3 flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">{dep.userEmail}</p>
                              <p className="text-xs text-slate-400 font-mono truncate">
                                {dep.paymentMethodName} · {dep.reference}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                              {formatCurrency(dep.amount)}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="dc-glass rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-semibold text-white">Orders Awaiting Manual Delivery</h2>
                    <button
                      type="button"
                      onClick={() => setTab('orders')}
                      className="text-xs text-cyan-400 hover:text-cyan-200 transition-colors"
                    >
                      View queue
                    </button>
                  </div>
                  {deliverableOrders.length === 0 ? (
                    <p className="text-sm text-slate-400 py-6 text-center">All VPS orders are fulfilled.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {deliverableOrders.slice(0, 5).map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-lg bg-[#040814]/85 border border-blue-900/60 hover:border-cyan-500/40 p-3 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {ord.packageName} ({ord.locationName})
                            </p>
                            <p className="text-xs text-slate-400 truncate">
                              {ord.userEmail} · {ord.orderType}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => prepareDeliveryForOrder(ord)}
                            className="px-3 py-1.5 rounded-lg dc-btn-primary text-white text-xs font-semibold shrink-0"
                          >
                            Deliver
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1B. TOTAL USERS MANAGEMENT */}
          {tab === 'total-users' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">Total Users Management</h1>
                <p className="text-sm text-slate-400 mt-0.5">
                  Manually control the Total Users metric displayed on the Customer Dashboard and Admin Overview. Registered database user count remains strictly separate.
                </p>
              </div>

              <div className="grid lg:grid-cols-12 gap-6 items-start">
                {/* Manual Total Users Control Card */}
                <div className="lg:col-span-7 dc-glass-elevated dc-neon-border dc-light-reflection rounded-2xl p-6 sm:p-7 space-y-5">
                  <div className="dc-neon-line absolute inset-x-0 top-0" />
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono uppercase tracking-wider text-cyan-300 mb-1">
                        Customer Dashboard Display Metric
                      </p>
                      <h2 className="text-xl font-bold text-white">Total Users</h2>
                      <p className="text-xs text-slate-400 mt-1">
                        Only the authorized administrator ({ADMIN_EMAIL}) can edit this number. It is never overwritten automatically.
                      </p>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0 shadow-[0_0_20px_-6px_rgba(34,211,238,0.5)]">
                      <UserCheck className="w-5 h-5 text-cyan-300" />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="text-xs text-slate-400 block mb-1">Currently Displayed Total Users</span>
                      <span className="text-4xl font-bold font-mono tabular-nums text-cyan-300">
                        {statsConfig.manualTotalUsers.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 sm:text-right space-y-1">
                      <p className="font-mono text-slate-300">Mode: Admin Manual Control</p>
                      <p className="font-mono text-slate-500">
                        Updated by {statsConfig.updatedBy || ADMIN_EMAIL}
                      </p>
                    </div>
                  </div>

                  {editingTotalUsers ? (
                    <form onSubmit={handleSaveTotalUsers} className="space-y-4 pt-1">
                      <div>
                        <label
                          htmlFor="manual-total-users-input"
                          className="block text-xs font-medium text-slate-300 mb-1.5"
                        >
                          Enter Displayed Total Users Number
                        </label>
                        <input
                          id="manual-total-users-input"
                          type="number"
                          min={0}
                          max={100000000}
                          step={1}
                          required
                          autoFocus
                          value={totalUsersInput}
                          onChange={(e) => setTotalUsersInput(e.target.value)}
                          className="w-full rounded-lg dc-input px-4 py-2.5 text-base font-mono"
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={savingTotalUsers}
                          className="px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
                        >
                          {savingTotalUsers ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={savingTotalUsers}
                          onClick={cancelEditTotalUsers}
                          className="px-4 py-2.5 rounded-lg dc-btn-ghost text-sm font-medium"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={savingTotalUsers}
                        onClick={startEditTotalUsers}
                        className="px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold inline-flex items-center gap-2"
                      >
                        <Edit3 className="w-4 h-4" />
                        Edit Total Users
                      </button>
                    </div>
                  )}
                </div>

                {/* Separate Automatic Database Counters */}
                <div className="lg:col-span-5 dc-glass dc-neon-border rounded-2xl p-6 space-y-4">
                  <div>
                    <p className="text-xs font-mono uppercase tracking-wider text-emerald-300 mb-1">
                      Real-Time Automatic Metrics
                    </p>
                    <h2 className="text-base font-bold text-white">Live Database Reference</h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Active VPS, Total Orders, and Pending Orders are always calculated automatically from Firestore. Registered database accounts stay independent from the manual Total Users display.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-slate-300">Active VPS (Automatic)</span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">{autoActiveVpsCount}</span>
                    </div>
                    <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-slate-300">Total Orders (Automatic)</span>
                      <span className="font-mono font-bold text-violet-300 tabular-nums">{autoTotalOrdersCount}</span>
                    </div>
                    <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-slate-300">Pending Orders (Automatic)</span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums">{pendingOrdersCount}</span>
                    </div>
                    <div className="dc-neon-line my-1" />
                    <div className="rounded-xl bg-[#040814]/85 border border-blue-900/60 px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-slate-300">Actual Registered DB Accounts</span>
                      <span className="font-mono font-bold text-white tabular-nums">{users.length}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. USER MANAGEMENT */}
          {tab === 'users' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">User Management</h1>
                  <p className="text-sm text-slate-400">
                    Inspect customer balances and manage suspension status. Only {ADMIN_EMAIL} can hold Administrator authority.
                  </p>
                </div>
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="rounded-lg dc-input px-3.5 py-2 text-sm w-full sm:w-64"
                />
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                      <th className="pb-2.5 font-medium">User</th>
                      <th className="pb-2.5 font-medium">Role</th>
                      <th className="pb-2.5 font-medium">Status</th>
                      <th className="pb-2.5 font-medium text-right">Wallet Balance</th>
                      <th className="pb-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-900/40">
                    {filteredUsers.map((u) => {
                      const isPrimaryAdmin = u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
                      return (
                        <tr key={u.uid} className="hover:bg-blue-950/25 transition-colors">
                          <td className="py-3">
                            <p className="font-medium text-white">
                              {u.name}
                              {isPrimaryAdmin && (
                                <span className="ml-2 text-[11px] font-mono text-violet-300">
                                  (Authorized Admin)
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-400">{u.email}</p>
                          </td>
                          <td className="py-3 text-slate-300">
                            {isPrimaryAdmin ? 'Authorized Admin' : u.role === 'admin' ? 'Legacy Admin (Normalize)' : 'Customer'}
                          </td>
                          <td
                            className={`py-3 text-xs font-medium capitalize ${
                              u.status === 'active' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {u.status}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-white">
                            {formatCurrency(u.walletBalance)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isPrimaryAdmin}
                                onClick={() =>
                                  updateUserStatusAdmin(u, u.status === 'active' ? 'suspended' : 'active')
                                    .then(() => {
                                      notify('Account status updated.', 'success');
                                      loadAll();
                                    })
                                    .catch((e) => notify(e.message, 'error'))
                                }
                                className="px-2.5 py-1 rounded dc-btn-ghost disabled:opacity-40 text-xs"
                              >
                                {u.status === 'active' ? 'Suspend' : 'Activate'}
                              </button>
                              {!isPrimaryAdmin && u.role === 'admin' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleUserAdminRole(u, false)
                                      .then(() => {
                                        notify('Account normalized to Customer role.', 'success');
                                        loadAll();
                                      })
                                      .catch((e) => notify(e.message, 'error'))
                                  }
                                  className="px-2.5 py-1 rounded border border-amber-500/40 bg-amber-600/15 hover:bg-amber-600/25 text-xs text-amber-200"
                                >
                                  Reset to Customer
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. VPS PACKAGES */}
          {tab === 'packages' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">VPS &amp; RDP Packages</h1>
                  <p className="text-sm text-slate-400">Add, edit, activate/deactivate, or remove service packages.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPkg({
                      id: '',
                      category: 'Windows VPS',
                      tier: 'Starter',
                      name: '',
                      priceUsd: 39,
                      ram: '4 GB DDR5',
                      cpu: '2 vCPU EPYC',
                      storage: '60 GB NVMe',
                      bandwidth: '3 TB Unmetered',
                      operatingSystem: 'Windows Server 2022',
                      durationDays: 30,
                      durationLabel: '30 Days',
                      availableLocationIds: locations.map((l) => l.id),
                      status: 'active',
                      sortOrder: packages.length + 1,
                    });
                    setPkgModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Add Package
                </button>
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                      <th className="pb-2.5 font-medium">Package</th>
                      <th className="pb-2.5 font-medium">Category · Tier</th>
                      <th className="pb-2.5 font-medium">Specs</th>
                      <th className="pb-2.5 font-medium">Duration</th>
                      <th className="pb-2.5 font-medium text-right">Price</th>
                      <th className="pb-2.5 font-medium">Status</th>
                      <th className="pb-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-900/40">
                    {packages.map((pkg) => (
                      <tr key={pkg.id} className="hover:bg-blue-950/25 transition-colors">
                        <td className="py-3">
                          <p className="font-medium text-white">{pkg.name}</p>
                          <p className="text-xs text-slate-400">{pkg.operatingSystem}</p>
                        </td>
                        <td className="py-3 text-slate-300">
                          {pkg.category} · {pkg.tier}
                        </td>
                        <td className="py-3 text-xs text-slate-400 font-mono">
                          {pkg.cpu} / {pkg.ram} / {pkg.storage}
                        </td>
                        <td className="py-3 text-slate-300">{pkg.durationLabel}</td>
                        <td className="py-3 text-right font-mono tabular-nums text-white">
                          {formatCurrency(pkg.priceUsd)}
                        </td>
                        <td
                          className={`py-3 text-xs font-medium capitalize ${
                            pkg.status === 'active' ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {pkg.status}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPkg({ ...pkg });
                                setPkgModalOpen(true);
                              }}
                              className="p-1.5 rounded dc-btn-ghost"
                              aria-label="Edit package"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                savePackageAdmin({
                                  ...pkg,
                                  status: pkg.status === 'active' ? 'inactive' : 'active',
                                })
                                  .then(() => {
                                    notify('Package status updated.', 'success');
                                    loadAll();
                                  })
                                  .catch((e) => notify(e.message, 'error'))
                              }
                              className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                            >
                              {pkg.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                deletePackageAdmin(pkg.id, pkg.name)
                                  .then(() => {
                                    notify('Package deleted.', 'info');
                                    loadAll();
                                  })
                                  .catch((e) => notify(e.message, 'error'))
                              }
                              className="p-1.5 rounded border border-red-500/35 text-red-400 hover:bg-red-500/15 transition-colors"
                              aria-label="Delete package"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. VPS LOCATIONS */}
          {tab === 'locations' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">Verified USA Locations</h1>
                  <p className="text-sm text-slate-400">
                    Only locations marked Verified and Active are visible to customers and on the homepage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingLoc({
                      id: '',
                      city: '',
                      state: '',
                      regionCode: 'us-',
                      ispType: 'Tier-1 Residential Fiber ISP',
                      verified: false,
                      verificationNote: '',
                      latencyTarget: '20 ms',
                      status: 'inactive',
                      sortOrder: locations.length + 1,
                    });
                    setLocModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Add Location
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {locations.map((loc) => (
                  <div key={loc.id} className="dc-glass dc-neon-border rounded-xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-white">
                          {loc.city}, {loc.state}
                        </h2>
                        <p className="text-xs text-slate-400 font-mono">
                          {loc.regionCode} · {loc.ispType}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          loc.verified && loc.status === 'active'
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {loc.verified ? 'Verified' : 'Unverified'} · {loc.status}
                      </span>
                    </div>
                    {loc.verificationNote && (
                      <p className="text-xs text-slate-300">{loc.verificationNote}</p>
                    )}
                    <div className="pt-3 border-t border-blue-900/50 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-400">{loc.latencyTarget}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLoc({ ...loc });
                            setLocModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveLocationAdmin({
                              ...loc,
                              verified: !loc.verified,
                            })
                              .then(() => {
                                notify('Location verification updated.', 'success');
                                loadAll();
                              })
                              .catch((e) => notify(e.message, 'error'))
                          }
                          className="px-2.5 py-1 rounded border border-cyan-500/40 text-xs text-cyan-300 hover:bg-cyan-500/10 transition-colors"
                        >
                          {loc.verified ? 'Unverify' : 'Verify IP'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveLocationAdmin({
                              ...loc,
                              status: loc.status === 'active' ? 'inactive' : 'active',
                            })
                              .then(() => {
                                notify('Location status updated.', 'success');
                                loadAll();
                              })
                              .catch((e) => notify(e.message, 'error'))
                          }
                          className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                        >
                          {loc.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            deleteLocationAdmin(loc.id, `${loc.city}, ${loc.state}`)
                              .then(() => {
                                notify('Location deleted.', 'info');
                                loadAll();
                              })
                              .catch((e) => notify(e.message, 'error'))
                          }
                          className="p-1 rounded border border-red-500/35 text-red-400 hover:bg-red-500/15 transition-colors"
                          aria-label="Delete location"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. VPS ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">VPS Orders</h1>
                  <p className="text-sm text-slate-400">Review paid wallet orders and initiate manual VPS provisioning.</p>
                </div>
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="all">All Orders</option>
                  <option value="pending">Pending</option>
                  <option value="provisioning">Provisioning</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                {filteredOrders.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">No matching VPS orders.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                        <th className="pb-2.5 font-medium">Order</th>
                        <th className="pb-2.5 font-medium">Customer</th>
                        <th className="pb-2.5 font-medium">Package · City</th>
                        <th className="pb-2.5 font-medium">Type</th>
                        <th className="pb-2.5 font-medium">Status</th>
                        <th className="pb-2.5 font-medium text-right">Amount</th>
                        <th className="pb-2.5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-900/40">
                      {filteredOrders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-blue-950/25 transition-colors">
                          <td className="py-3 font-mono text-xs text-slate-300">{ord.id}</td>
                          <td className="py-3">
                            <p className="text-white">{ord.userName}</p>
                            <p className="text-xs text-slate-400">{ord.userEmail}</p>
                          </td>
                          <td className="py-3">
                            <p className="text-white">{ord.packageName}</p>
                            <p className="text-xs text-slate-400">
                              {ord.locationName} · {ord.durationDays}d
                            </p>
                          </td>
                          <td className="py-3 capitalize text-slate-300">{ord.orderType}</td>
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
                          <td className="py-3 text-right">
                            {(ord.status === 'pending' || ord.status === 'provisioning') && (
                              <div className="inline-flex items-center gap-2">
                                {ord.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateOrderStatusAdmin(ord, 'provisioning')
                                        .then(() => {
                                          notify('Order marked provisioning.', 'info');
                                          loadAll();
                                        })
                                        .catch((e) => notify(e.message, 'error'))
                                    }
                                    className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                                  >
                                    Provisioning
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => prepareDeliveryForOrder(ord)}
                                  className="px-2.5 py-1 rounded dc-btn-primary text-xs font-semibold text-white"
                                >
                                  Deliver VPS
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateOrderStatusAdmin(ord, 'cancelled')
                                      .then(() => {
                                        notify('Order cancelled and refunded to wallet.', 'info');
                                        loadAll();
                                      })
                                      .catch((e) => notify(e.message, 'error'))
                                  }
                                  className="px-2.5 py-1 rounded border border-red-500/35 text-xs text-red-300 hover:bg-red-500/15 transition-colors"
                                >
                                  Cancel &amp; Refund
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 6. MANUAL VPS DELIVERY */}
          {tab === 'delivery' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white">Manual VPS Delivery</h1>
                <p className="text-sm text-slate-400">
                  Provision dedicated VPS/RDP credentials for an order. Credentials become immediately visible strictly to the owning customer and administrators.
                </p>
              </div>

              {deliverableOrders.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center text-slate-400">
                  No pending or provisioning orders awaiting delivery right now.
                </div>
              ) : (
                <form onSubmit={handleDeliverVps} className="dc-glass-elevated dc-neon-border dc-light-reflection rounded-xl p-6 space-y-5">
                  <div className="dc-neon-line absolute inset-x-0 top-0" />
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Target Order to Deliver
                    </label>
                    <select
                      value={selectedDeliveryOrder?.id || ''}
                      onChange={(e) => {
                        const found = orders.find((o) => o.id === e.target.value);
                        if (found) prepareDeliveryForOrder(found);
                      }}
                      className="w-full rounded-lg dc-input px-3.5 py-2.5 text-sm"
                    >
                      {deliverableOrders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.id} — {o.userEmail} — {o.packageName} ({o.locationName}, {o.orderType})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedDeliveryOrder?.customerNotes && (
                    <div className="rounded-lg bg-[#040814]/85 border border-blue-900/60 px-4 py-2.5 text-xs text-slate-300">
                      Customer Notes: {selectedDeliveryOrder.customerNotes}
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">VPS Name</label>
                      <input
                        type="text"
                        required
                        value={delVpsName}
                        onChange={(e) => setDelVpsName(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Operating System</label>
                      <input
                        type="text"
                        required
                        value={delOs}
                        onChange={(e) => setDelOs(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">IP Address</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. 72.14.201.88"
                        value={delIp}
                        onChange={(e) => setDelIp(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                      <input
                        type="text"
                        required
                        value={delUser}
                        onChange={(e) => setDelUser(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-300">Password</label>
                        <button
                          type="button"
                          onClick={() => setDelPass(generateStrongPassword())}
                          className="text-[11px] text-cyan-400 hover:text-cyan-200 transition-colors"
                        >
                          Generate
                        </button>
                      </div>
                      <input
                        type="text"
                        required
                        value={delPass}
                        onChange={(e) => setDelPass(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Port</label>
                      <input
                        type="text"
                        required
                        value={delPort}
                        onChange={(e) => setDelPort(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Start Date</label>
                      <input
                        type="date"
                        required
                        value={delStartDate}
                        onChange={(e) => setDelStartDate(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Expiry Date</label>
                      <input
                        type="date"
                        required
                        value={delExpiryDate}
                        onChange={(e) => setDelExpiryDate(e.target.value)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Status</label>
                      <select
                        value={delStatus}
                        onChange={(e) => setDelStatus(e.target.value as VpsStatus)}
                        className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                      >
                        <option value="active">Active</option>
                        <option value="expiring_soon">Expiring Soon</option>
                        <option value="expired">Expired</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingDelivery}
                      className="px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold flex items-center gap-2"
                    >
                      {submittingDelivery && <Loader2 className="w-4 h-4 animate-spin" />}
                      Deliver VPS Credentials
                    </button>
                  </div>
                </form>
              )}

              {/* Delivered Instances Inventory */}
              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                <h2 className="text-base font-semibold text-white mb-4">Delivered VPS Inventory</h2>
                {vpsInstances.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">No delivered VPS instances yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                        <th className="pb-2.5 font-medium">VPS Name</th>
                        <th className="pb-2.5 font-medium">Customer</th>
                        <th className="pb-2.5 font-medium">IP · Port</th>
                        <th className="pb-2.5 font-medium">Term</th>
                        <th className="pb-2.5 font-medium">Status</th>
                        <th className="pb-2.5 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-900/40">
                      {vpsInstances.map((vps) => (
                        <tr key={vps.id} className="hover:bg-blue-950/25 transition-colors">
                          <td className="py-3">
                            <p className="font-medium text-white">{vps.vpsName}</p>
                            <p className="text-xs text-slate-400">{vps.locationName} · {vps.operatingSystem}</p>
                          </td>
                          <td className="py-3 text-xs text-slate-300">{vps.userEmail}</td>
                          <td className="py-3 font-mono text-xs text-cyan-200">
                            {vps.ipAddress}:{vps.port}
                          </td>
                          <td className="py-3 font-mono text-xs text-slate-400">
                            {vps.startDate} → {vps.expiryDate}
                          </td>
                          <td className="py-3 text-xs capitalize text-emerald-400">{vps.status}</td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                updateVpsInstanceAdmin({
                                  ...vps,
                                  status: vps.status === 'active' ? 'suspended' : 'active',
                                })
                                  .then(() => {
                                    notify('VPS status updated.', 'success');
                                    loadAll();
                                  })
                                  .catch((e) => notify(e.message, 'error'))
                              }
                              className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                            >
                              {vps.status === 'active' ? 'Suspend' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 7. PAYMENT METHODS MANAGEMENT */}
          {tab === 'payment-methods' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">Payment Methods Management</h1>
                  <p className="text-sm text-slate-400">
                    Active methods appear automatically on the Customer Add Funds page. Inactive methods are hidden.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPm({
                      id: '',
                      name: '',
                      type: 'custom',
                      logoUrl: DEFAULT_SANDBOX_LOGO_SVG,
                      instructions: '',
                      minDeposit: 10,
                      maxDeposit: 2500,
                      isDemo: false,
                      status: 'active',
                      sortOrder: paymentMethods.length + 1,
                    });
                    setPmModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Add Payment Method
                </button>
              </div>

              {paymentMethods.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center text-slate-400">
                  No payment methods configured yet. Add one to enable customer wallet deposits.
                </div>
              ) : (
                <div className="space-y-3">
                  {paymentMethods.map((pm, index) => (
                    <div
                      key={pm.id}
                      className="dc-glass dc-neon-border rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-[#040814]/85 border border-blue-900/60 overflow-hidden shrink-0 flex items-center justify-center">
                          {pm.logoUrl ? (
                            <img
                              src={pm.logoUrl}
                              alt={pm.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-1.5"
                            />
                          ) : (
                            <CreditCard className="w-5 h-5 text-cyan-400" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <h2 className="text-base font-bold text-white">{pm.name}</h2>
                            <span
                              className={`text-xs font-medium capitalize ${
                                pm.status === 'active' ? 'text-emerald-400' : 'text-slate-500'
                              }`}
                            >
                              · {pm.status}
                            </span>
                            {pm.isDemo && <span className="text-xs text-cyan-400">· Sandbox</span>}
                          </div>
                          <p className="text-xs text-slate-400 font-mono tabular-nums">
                            Limits: ${pm.minDeposit} – ${pm.maxDeposit} · Order #{pm.sortOrder}
                          </p>
                          <p className="text-xs text-slate-300 line-clamp-2">{pm.instructions}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMovePaymentMethod(index, -1)}
                          className="p-1.5 rounded dc-btn-ghost disabled:opacity-30"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === paymentMethods.length - 1}
                          onClick={() => handleMovePaymentMethod(index, 1)}
                          className="p-1.5 rounded dc-btn-ghost disabled:opacity-30"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPm({ ...pm });
                            setPmModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            savePaymentMethodAdmin({
                              ...pm,
                              status: pm.status === 'active' ? 'inactive' : 'active',
                            })
                              .then(() => {
                                notify('Payment method visibility updated.', 'success');
                                loadAll();
                              })
                              .catch((e) => notify(e.message, 'error'))
                          }
                          className="px-2.5 py-1 rounded dc-btn-ghost text-xs"
                        >
                          {pm.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            deletePaymentMethodAdmin(pm.id, pm.name)
                              .then(() => {
                                notify('Payment method deleted.', 'info');
                                loadAll();
                              })
                              .catch((e) => notify(e.message, 'error'))
                          }
                          className="p-1.5 rounded border border-red-500/35 text-red-400 hover:bg-red-500/15 transition-colors"
                          title="Delete (only if no dependent deposit records exist)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. ADD FUND REQUESTS */}
          {tab === 'deposits' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">Add Fund Requests</h1>
                  <p className="text-sm text-slate-400">
                    Verify payment references before crediting customer wallets atomically.
                  </p>
                </div>
                <select
                  value={depositStatusFilter}
                  onChange={(e) => setDepositStatusFilter(e.target.value)}
                  className="rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="pending">Pending Review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="all">All Requests</option>
                </select>
              </div>

              {filteredDeposits.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center text-slate-400">
                  No deposit requests in this view.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredDeposits.map((dep) => (
                    <div key={dep.id} className="dc-glass dc-neon-border rounded-xl p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-bold text-white tabular-nums">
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
                              · {dep.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-0.5">
                            {dep.userName} ({dep.userEmail}) · {dep.paymentMethodName}
                          </p>
                          <p className="text-xs text-slate-400 font-mono mt-0.5">
                            Ref: {dep.reference} · {formatTimestamp(dep.createdAt)}
                          </p>
                          {dep.notes && <p className="text-xs text-slate-300 mt-1">Note: {dep.notes}</p>}
                        </div>

                        {dep.status === 'pending' && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              placeholder="Verification note (optional)"
                              value={depositNotes[dep.id] || ''}
                              onChange={(e) =>
                                setDepositNotes((prev) => ({ ...prev, [dep.id]: e.target.value }))
                              }
                              className="rounded-lg dc-input px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              disabled={processingId === dep.id}
                              onClick={() => handleDepositDecision(dep, 'approved')}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-[0_0_16px_-4px_rgba(16,185,129,0.55)] transition-all"
                            >
                              {processingId === dep.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Approve &amp; Credit
                            </button>
                            <button
                              type="button"
                              disabled={processingId === dep.id}
                              onClick={() => handleDepositDecision(dep, 'rejected')}
                              className="px-3.5 py-1.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 text-xs font-semibold transition-colors"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                      {dep.adminNote && dep.status !== 'pending' && (
                        <p className="text-xs text-slate-400 border-t border-blue-900/50 pt-2">
                          Admin Note: {dep.adminNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 9. WALLET TRANSACTIONS */}
          {tab === 'transactions' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-white">Global Wallet Transactions</h1>
                  <p className="text-sm text-slate-400">Immutable platform-wide financial ledger.</p>
                </div>
                <input
                  type="search"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search email, ID, or reference..."
                  className="rounded-lg dc-input px-3.5 py-2 text-sm w-full sm:w-72"
                />
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                      <th className="pb-2.5 font-medium">Tx ID</th>
                      <th className="pb-2.5 font-medium">Customer</th>
                      <th className="pb-2.5 font-medium">Type</th>
                      <th className="pb-2.5 font-medium">Reference</th>
                      <th className="pb-2.5 font-medium text-right">Amount</th>
                      <th className="pb-2.5 font-medium text-right">Balance After</th>
                      <th className="pb-2.5 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-900/40">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-blue-950/25 transition-colors">
                        <td className="py-3 font-mono text-xs text-slate-300">{tx.id}</td>
                        <td className="py-3 text-slate-200">{tx.userEmail}</td>
                        <td className="py-3 capitalize text-slate-300">{tx.type.replace('_', ' ')}</td>
                        <td className="py-3 text-slate-400 max-w-[220px] truncate">{tx.reference}</td>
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
              </div>
            </div>
          )}

          {/* 10. SUPPORT TICKETS */}
          {tab === 'tickets' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Support Tickets</h1>
                <p className="text-sm text-slate-400">Respond to customer provisioning, billing, and technical inquiries.</p>
              </div>
              {tickets.length === 0 ? (
                <div className="dc-glass rounded-xl p-8 text-center text-slate-400">No support tickets yet.</div>
              ) : (
                <div className="space-y-4">
                  {tickets.map((tkt) => {
                    const draft = ticketReplies[tkt.id] || {
                      reply: tkt.adminReply || '',
                      status: tkt.status,
                    };
                    return (
                      <div key={tkt.id} className="dc-glass dc-neon-border rounded-xl p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h2 className="text-base font-bold text-white">{tkt.subject}</h2>
                            <p className="text-xs text-slate-400">
                              {tkt.userName} ({tkt.userEmail}) · {tkt.category} · {formatTimestamp(tkt.createdAt)}
                            </p>
                          </div>
                          <span className="text-xs font-medium capitalize text-amber-300">
                            {tkt.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-sm text-slate-300 whitespace-pre-line">{tkt.message}</p>
                        <div className="pt-3 border-t border-blue-900/50 grid sm:grid-cols-12 gap-3 items-start">
                          <textarea
                            rows={2}
                            placeholder="Write administrator reply..."
                            value={draft.reply}
                            onChange={(e) =>
                              setTicketReplies((prev) => ({
                                ...prev,
                                [tkt.id]: { ...draft, reply: e.target.value },
                              }))
                            }
                            className="sm:col-span-8 rounded-lg dc-input px-3 py-2 text-sm"
                          />
                          <div className="sm:col-span-4 flex flex-col gap-2">
                            <select
                              value={draft.status}
                              onChange={(e) =>
                                setTicketReplies((prev) => ({
                                  ...prev,
                                  [tkt.id]: { ...draft, status: e.target.value as TicketStatus },
                                }))
                              }
                              className="rounded-lg dc-input px-3 py-2 text-xs"
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In Progress</option>
                              <option value="resolved">Resolved</option>
                              <option value="closed">Closed</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                replyToTicketAdmin(tkt.id, draft.reply, draft.status)
                                  .then(() => {
                                    notify('Ticket reply saved.', 'success');
                                    loadAll();
                                  })
                                  .catch((e) => notify(e.message, 'error'))
                              }
                              className="px-3 py-2 rounded-lg dc-btn-primary text-white text-xs font-semibold"
                            >
                              Send Reply &amp; Update
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 11. REPORTS & AUDIT LOGS */}
          {tab === 'reports' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-white">Reports &amp; Audit Logs</h1>
                <p className="text-sm text-slate-400">Platform financial metrics and immutable administrative action trail.</p>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Approved Deposits Volume</p>
                  <p className="text-2xl font-bold text-emerald-400 tabular-nums">
                    {formatCurrency(approvedDepositTotal)}
                  </p>
                </div>
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Total VPS Order Value</p>
                  <p className="text-2xl font-bold text-cyan-300 tabular-nums">
                    {formatCurrency(vpsRevenueTotal)}
                  </p>
                </div>
                <div className="dc-glass dc-neon-border rounded-xl p-5">
                  <p className="text-xs text-slate-400 mb-1">Customer Wallet Liability</p>
                  <p className="text-2xl font-bold text-white tabular-nums">
                    {formatCurrency(users.reduce((sum, u) => sum + (u.walletBalance || 0), 0))}
                  </p>
                </div>
              </div>

              <div className="dc-glass rounded-xl p-5 overflow-x-auto">
                <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-violet-400 drop-shadow-[0_0_8px_rgba(167,139,250,0.65)]" />
                  Immutable Admin Audit Logs
                </h2>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4 text-center">No audit events recorded yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-blue-900/50 text-xs text-slate-400 text-left">
                        <th className="pb-2.5 font-medium">Action</th>
                        <th className="pb-2.5 font-medium">Admin</th>
                        <th className="pb-2.5 font-medium">Details</th>
                        <th className="pb-2.5 font-medium text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-900/40">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-blue-950/25 transition-colors">
                          <td className="py-2.5 font-mono text-xs text-violet-300">{log.action}</td>
                          <td className="py-2.5 text-xs text-slate-300">{log.adminEmail}</td>
                          <td className="py-2.5 text-xs text-slate-400">{log.details}</td>
                          <td className="py-2.5 text-right text-xs text-slate-500">
                            {formatTimestamp(log.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 12. WEBSITE SETTINGS */}
          {tab === 'settings' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingSettings(true);
                try {
                  await saveSiteSettings(siteSettings);
                  notify('Website settings saved live.', 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Save failed.', 'error');
                } finally {
                  setSavingSettings(false);
                }
              }}
              className="max-w-3xl dc-glass-elevated dc-neon-border dc-light-reflection rounded-xl p-6 space-y-4"
            >
              <div className="dc-neon-line absolute inset-x-0 top-0" />
              <div>
                <h1 className="text-2xl font-bold text-white">Website Settings</h1>
                <p className="text-sm text-slate-400">Edit homepage copy, support email, sandbox notices, and legal summaries.</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Brand Name</label>
                  <input
                    type="text"
                    required
                    value={siteSettings.brandName}
                    onChange={(e) => setSiteSettings({ ...siteSettings, brandName: e.target.value })}
                    className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Support Email</label>
                  <input
                    type="email"
                    required
                    value={siteSettings.supportEmail}
                    onChange={(e) => setSiteSettings({ ...siteSettings, supportEmail: e.target.value })}
                    className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Hero Title</label>
                <input
                  type="text"
                  required
                  value={siteSettings.heroTitle}
                  onChange={(e) => setSiteSettings({ ...siteSettings, heroTitle: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Hero Subtitle</label>
                <textarea
                  rows={2}
                  required
                  value={siteSettings.heroSubtitle}
                  onChange={(e) => setSiteSettings({ ...siteSettings, heroSubtitle: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Sandbox / Billing Notice</label>
                <input
                  type="text"
                  required
                  value={siteSettings.sandboxModeNotice}
                  onChange={(e) => setSiteSettings({ ...siteSettings, sandboxModeNotice: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Terms of Service Summary</label>
                <textarea
                  rows={3}
                  required
                  value={siteSettings.termsSummary}
                  onChange={(e) => setSiteSettings({ ...siteSettings, termsSummary: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Privacy Policy Summary</label>
                <textarea
                  rows={3}
                  required
                  value={siteSettings.privacySummary}
                  onChange={(e) => setSiteSettings({ ...siteSettings, privacySummary: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold flex items-center gap-2"
                >
                  {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Website Settings
                </button>
              </div>
            </form>
          )}
        </main>
      </div>

      {/* PACKAGE MODAL */}
      {pkgModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePackage}
            className="dc-glass-elevated dc-neon-border dc-light-reflection relative overflow-hidden max-w-xl w-full rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="dc-neon-line absolute inset-x-0 top-0" />
            <div className="flex items-center justify-between border-b border-blue-900/50 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingPkg.id ? 'Edit VPS Package' : 'Add VPS Package'}
              </h3>
              <button type="button" onClick={() => setPkgModalOpen(false)} className="text-slate-400 hover:text-cyan-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Package Name</label>
                <input
                  type="text"
                  required
                  value={editingPkg.name}
                  onChange={(e) => setEditingPkg({ ...editingPkg, name: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Category</label>
                <select
                  value={editingPkg.category}
                  onChange={(e) => setEditingPkg({ ...editingPkg, category: e.target.value as ServiceCategory })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="Windows VPS">Windows VPS</option>
                  <option value="Linux VPS">Linux VPS</option>
                  <option value="Residential RDP">Residential RDP</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Tier</label>
                <select
                  value={editingPkg.tier}
                  onChange={(e) => setEditingPkg({ ...editingPkg, tier: e.target.value as PackageTier })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="Starter">Starter</option>
                  <option value="Professional">Professional</option>
                  <option value="Premium">Premium</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Duration</label>
                <select
                  value={editingPkg.durationDays}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, durationDays: Number(e.target.value) as DurationDays })
                  }
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value={1}>1 Day</option>
                  <option value={7}>7 Days</option>
                  <option value={15}>15 Days</option>
                  <option value={30}>30 Days</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Price (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={editingPkg.priceUsd}
                  onChange={(e) => setEditingPkg({ ...editingPkg, priceUsd: Number(e.target.value) })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Status</label>
                <select
                  value={editingPkg.status}
                  onChange={(e) => setEditingPkg({ ...editingPkg, status: e.target.value as RecordStatus })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">CPU</label>
                <input
                  type="text"
                  required
                  value={editingPkg.cpu}
                  onChange={(e) => setEditingPkg({ ...editingPkg, cpu: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">RAM</label>
                <input
                  type="text"
                  required
                  value={editingPkg.ram}
                  onChange={(e) => setEditingPkg({ ...editingPkg, ram: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Storage</label>
                <input
                  type="text"
                  required
                  value={editingPkg.storage}
                  onChange={(e) => setEditingPkg({ ...editingPkg, storage: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Bandwidth</label>
                <input
                  type="text"
                  required
                  value={editingPkg.bandwidth}
                  onChange={(e) => setEditingPkg({ ...editingPkg, bandwidth: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Operating System</label>
              <input
                type="text"
                required
                value={editingPkg.operatingSystem}
                onChange={(e) => setEditingPkg({ ...editingPkg, operatingSystem: e.target.value })}
                className="w-full rounded-lg dc-input px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPkgModalOpen(false)}
                className="px-4 py-2 rounded-lg dc-btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
              >
                Save Package
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LOCATION MODAL */}
      {locModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveLocation} className="dc-glass-elevated dc-neon-border dc-light-reflection relative overflow-hidden max-w-lg w-full rounded-2xl p-6 space-y-4">
            <div className="dc-neon-line absolute inset-x-0 top-0" />
            <div className="flex items-center justify-between border-b border-blue-900/50 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingLoc.id ? 'Edit Location' : 'Add USA Location'}
              </h3>
              <button type="button" onClick={() => setLocModalOpen(false)} className="text-slate-400 hover:text-cyan-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">City</label>
                <input
                  type="text"
                  required
                  value={editingLoc.city}
                  onChange={(e) => setEditingLoc({ ...editingLoc, city: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">State</label>
                <input
                  type="text"
                  required
                  value={editingLoc.state}
                  onChange={(e) => setEditingLoc({ ...editingLoc, state: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Region Code</label>
                <input
                  type="text"
                  required
                  value={editingLoc.regionCode}
                  onChange={(e) => setEditingLoc({ ...editingLoc, regionCode: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Latency Target</label>
                <input
                  type="text"
                  value={editingLoc.latencyTarget || ''}
                  onChange={(e) => setEditingLoc({ ...editingLoc, latencyTarget: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">ISP Type</label>
              <input
                type="text"
                required
                value={editingLoc.ispType}
                onChange={(e) => setEditingLoc({ ...editingLoc, ispType: e.target.value })}
                className="w-full rounded-lg dc-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Verification Note</label>
              <input
                type="text"
                value={editingLoc.verificationNote || ''}
                onChange={(e) => setEditingLoc({ ...editingLoc, verificationNote: e.target.value })}
                className="w-full rounded-lg dc-input px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={editingLoc.verified}
                  onChange={(e) => setEditingLoc({ ...editingLoc, verified: e.target.checked })}
                />
                Lawful Residential IP Verified
              </label>
              <select
                value={editingLoc.status}
                onChange={(e) => setEditingLoc({ ...editingLoc, status: e.target.value as RecordStatus })}
                className="rounded-lg dc-input px-3 py-1.5 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLocModalOpen(false)}
                className="px-4 py-2 rounded-lg dc-btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
              >
                Save Location
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PAYMENT METHOD MODAL */}
      {pmModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePaymentMethod}
            className="dc-glass-elevated dc-neon-border dc-light-reflection relative overflow-hidden max-w-lg w-full rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="dc-neon-line absolute inset-x-0 top-0" />
            <div className="flex items-center justify-between border-b border-blue-900/50 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingPm.id ? 'Edit Payment Method' : 'Add Payment Method'}
              </h3>
              <button type="button" onClick={() => setPmModalOpen(false)} className="text-slate-400 hover:text-cyan-300 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Method Name</label>
                <input
                  type="text"
                  required
                  value={editingPm.name}
                  onChange={(e) => setEditingPm({ ...editingPm, name: e.target.value })}
                  placeholder="e.g. USDC (ERC-20 / TRC-20)"
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Category Type</label>
                <select
                  value={editingPm.type}
                  onChange={(e) => setEditingPm({ ...editingPm, type: e.target.value })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm"
                >
                  <option value="demo_sandbox">Sandbox / Demo</option>
                  <option value="bank_transfer">Bank Transfer / Wire</option>
                  <option value="crypto">Cryptocurrency</option>
                  <option value="card_gateway">Payment Gateway</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Min Deposit (USD)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={editingPm.minDeposit}
                  onChange={(e) => setEditingPm({ ...editingPm, minDeposit: Number(e.target.value) })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Max Deposit (USD)</label>
                <input
                  type="number"
                  min={editingPm.minDeposit}
                  required
                  value={editingPm.maxDeposit}
                  onChange={(e) => setEditingPm({ ...editingPm, maxDeposit: Number(e.target.value) })}
                  className="w-full rounded-lg dc-input px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Logo Upload or URL</label>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-[#040814]/85 border border-blue-900/60 overflow-hidden shrink-0 flex items-center justify-center">
                  {editingPm.logoUrl ? (
                    <img src={editingPm.logoUrl} alt="Logo preview" className="w-full h-full object-contain p-1" />
                  ) : (
                    <CreditCard className="w-5 h-5 text-slate-500" />
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg dc-btn-ghost text-xs cursor-pointer shrink-0">
                  {uploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload Logo
                  <input type="file" accept="image/*" onChange={handleLogoFileUpload} className="hidden" />
                </label>
                <input
                  type="text"
                  value={editingPm.logoUrl}
                  onChange={(e) => setEditingPm({ ...editingPm, logoUrl: e.target.value })}
                  placeholder="https://... or uploaded image"
                  className="flex-1 rounded-lg dc-input px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Customer Payment Instructions</label>
              <textarea
                rows={3}
                required
                value={editingPm.instructions}
                onChange={(e) => setEditingPm({ ...editingPm, instructions: e.target.value })}
                placeholder="Provide wallet address, bank routing instructions, or sandbox reference steps..."
                className="w-full rounded-lg dc-input px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={editingPm.isDemo}
                  onChange={(e) => setEditingPm({ ...editingPm, isDemo: e.target.checked })}
                />
                Sandbox / Demo Mode Method
              </label>
              <select
                value={editingPm.status}
                onChange={(e) => setEditingPm({ ...editingPm, status: e.target.value as RecordStatus })}
                className="rounded-lg dc-input px-3 py-1.5 text-sm"
              >
                <option value="active">Active (Visible to Customers)</option>
                <option value="inactive">Inactive (Hidden)</option>
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPmModalOpen(false)}
                className="px-4 py-2 rounded-lg dc-btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold"
              >
                Save Payment Method
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
