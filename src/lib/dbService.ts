import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  DEFAULT_SITE_SETTINGS,
  INITIAL_LOCATIONS,
  INITIAL_PACKAGES,
  INITIAL_PAYMENT_METHODS,
} from './catalogSeed';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import type {
  AuditLog,
  DashboardStatsConfig,
  DepositRequest,
  LocationNode,
  OrderType,
  PaymentMethod,
  SiteSettings,
  SupportTicket,
  TicketCategory,
  TicketStatus,
  UserProfile,
  VpsInstance,
  VpsOrder,
  VpsPackage,
  VpsStatus,
  WalletTransaction,
} from '../types';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function roundUsd(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function normalizeReferenceKey(reference: string): string {
  const cleaned = reference
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  try {
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (ts instanceof Date) {
      return ts.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (typeof ts === 'string') {
      return new Date(ts).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
  } catch {
    return '—';
  }
  return '—';
}

// --- Bootstrap & Settings ---
export async function bootstrapCatalogIfNeeded(isAdminUser: boolean): Promise<void> {
  if (!isAdminUser) return;
  try {
    const siteRef = doc(db, 'settings', 'site');
    const siteSnap = await getDoc(siteRef);
    if (siteSnap.exists()) return;

    const batch = writeBatch(db);
    batch.set(siteRef, {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    for (const loc of INITIAL_LOCATIONS) {
      batch.set(doc(db, 'locations', loc.id), {
        ...loc,
        updatedAt: serverTimestamp(),
      });
    }

    for (const pm of INITIAL_PAYMENT_METHODS) {
      batch.set(doc(db, 'paymentMethods', pm.id), {
        ...pm,
        updatedAt: serverTimestamp(),
      });
    }

    for (const pkg of INITIAL_PACKAGES) {
      batch.set(doc(db, 'packages', pkg.id), {
        ...pkg,
        updatedAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || 'system',
      adminEmail: auth.currentUser?.email || ADMIN_EMAIL,
      action: 'BOOTSTRAP_INITIAL_CATALOG',
      targetCollection: 'settings',
      targetId: 'site',
      details: 'Initialized 8 verified USA locations, 36 VPS/RDP packages, sandbox payment method, and site settings.',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/site');
  }
}

export async function fetchSiteSettings(): Promise<SiteSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    return snap.exists() ? (snap.data() as SiteSettings) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/site');
  }
}

export async function saveSiteSettings(settings: Omit<SiteSettings, 'updatedAt'>): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'site'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'UPDATE_SITE_SETTINGS',
      targetCollection: 'settings',
      targetId: 'site',
      details: `Updated website settings (${settings.brandName}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/site');
  }
}

// --- User Profile & Auth Sync ---
export async function ensureUserProfile(
  uid: string,
  email: string,
  name: string,
  emailVerified: boolean
): Promise<UserProfile> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    const isAuthorizedAdmin = email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() && emailVerified;

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (isAuthorizedAdmin) {
        if (existing.role !== 'admin') {
          await updateDoc(userRef, {
            role: 'admin',
            updatedAt: serverTimestamp(),
          });
        }
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef).catch(() => null);
        if (!adminSnap?.exists()) {
          await setDoc(adminRef, {
            uid,
            email: ADMIN_EMAIL,
            grantedBy: uid,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        return { ...existing, role: 'admin' };
      }
      return { ...existing, role: 'customer' };
    }

    const assignedRole = isAuthorizedAdmin ? 'admin' : 'customer';

    const newProfile: UserProfile = {
      uid,
      name: (name || email.split('@')[0] || 'Cloud User').slice(0, 100),
      email: email.slice(0, 160),
      role: assignedRole,
      status: 'active',
      walletBalance: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);

    if (isAuthorizedAdmin) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: ADMIN_EMAIL,
        grantedBy: uid,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function checkIsAdminUser(uid: string, email: string | null, emailVerified: boolean): Promise<boolean> {
  if (!uid || !email || !emailVerified) return false;
  if (email.trim().toLowerCase() !== ADMIN_EMAIL.toLowerCase()) return false;
  try {
    const [adminSnap, userSnap] = await Promise.all([
      getDoc(doc(db, 'admins', uid)).catch(() => null),
      getDoc(doc(db, 'users', uid)).catch(() => null),
    ]);
    const hasAdminDoc =
      !!adminSnap?.exists() &&
      String(adminSnap.data()?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
    const hasAdminRole =
      !!userSnap?.exists() &&
      userSnap.data()?.role === 'admin' &&
      String(userSnap.data()?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
    return hasAdminDoc && hasAdminRole;
  } catch {
    return false;
  }
}

export async function updateCustomerProfile(uid: string, data: { name: string; phone: string; company: string }): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: data.name.trim().slice(0, 100),
      phone: data.phone.trim().slice(0, 40),
      company: data.company.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// --- Public & Catalog Reads ---
export async function fetchVerifiedLocations(): Promise<LocationNode[]> {
  try {
    const q = query(
      collection(db, 'locations'),
      where('verified', '==', true),
      where('status', '==', 'active'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as LocationNode)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'locations');
  }
}

export async function fetchAllLocationsAdmin(): Promise<LocationNode[]> {
  try {
    const q = query(collection(db, 'locations'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as LocationNode)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'locations');
  }
}

export async function fetchActivePackages(): Promise<VpsPackage[]> {
  try {
    const q = query(collection(db, 'packages'), where('status', '==', 'active'), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as VpsPackage)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'packages');
  }
}

export async function fetchAllPackagesAdmin(): Promise<VpsPackage[]> {
  try {
    const q = query(collection(db, 'packages'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as VpsPackage)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'packages');
  }
}

export async function fetchActivePaymentMethods(): Promise<PaymentMethod[]> {
  try {
    const q = query(collection(db, 'paymentMethods'), where('status', '==', 'active'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PaymentMethod)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'paymentMethods');
  }
}

export async function fetchAllPaymentMethodsAdmin(): Promise<PaymentMethod[]> {
  try {
    const q = query(collection(db, 'paymentMethods'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PaymentMethod)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'paymentMethods');
  }
}

// --- Customer Data Reads ---
export async function fetchCustomerDeposits(uid: string): Promise<DepositRequest[]> {
  try {
    const q = query(
      collection(db, 'depositRequests'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DepositRequest);
  } catch {
    // Fallback without composite index if needed
    try {
      const q = query(collection(db, 'depositRequests'), where('userId', '==', uid), limit(50));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as DepositRequest);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'depositRequests');
    }
  }
}

export async function fetchCustomerOrders(uid: string): Promise<VpsOrder[]> {
  try {
    const q = query(collection(db, 'orders'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VpsOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchCustomerVpsInstances(uid: string): Promise<VpsInstance[]> {
  try {
    const q = query(collection(db, 'vpsInstances'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VpsInstance);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'vpsInstances');
  }
}

export async function fetchCustomerTransactions(uid: string): Promise<WalletTransaction[]> {
  try {
    const q = query(collection(db, 'transactions'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WalletTransaction);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'transactions');
  }
}

export async function fetchCustomerTickets(uid: string): Promise<SupportTicket[]> {
  try {
    const q = query(collection(db, 'tickets'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportTicket);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tickets');
  }
}

// --- Customer Mutations ---
export async function submitDepositRequest(params: {
  profile: UserProfile;
  method: PaymentMethod;
  amount: number;
  reference: string;
  notes?: string;
}): Promise<string> {
  const { profile, method, amount, reference, notes } = params;
  const cleanAmount = roundUsd(amount);
  const referenceKey = normalizeReferenceKey(reference);

  if (referenceKey.length < 3) {
    throw new Error('Payment reference must contain at least 3 alphanumeric characters.');
  }
  if (cleanAmount < method.minDeposit || cleanAmount > method.maxDeposit) {
    throw new Error(`Amount must be between $${method.minDeposit} and $${method.maxDeposit}.`);
  }

  // Check duplicate reference proactively for clearer UX (also enforced in Firestore Rules)
  try {
    const refDoc = await getDoc(doc(db, 'depositReferences', referenceKey));
    if (refDoc.exists()) {
      throw new Error('This payment reference has already been submitted. Duplicate references are blocked.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been submitted')) {
      throw error;
    }
    // If read denied because another user owns the referenceKey, that means it already exists!
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      throw new Error('This payment reference has already been submitted. Please use a unique reference.');
    }
  }

  const requestId = makeId('dep');
  const batch = writeBatch(db);

  const reqPayload: Record<string, unknown> = {
    id: requestId,
    userId: profile.uid,
    userEmail: profile.email,
    userName: profile.name,
    paymentMethodId: method.id,
    paymentMethodName: method.name,
    amount: cleanAmount,
    reference: reference.trim().slice(0, 120),
    referenceKey,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (notes && notes.trim()) {
    reqPayload.notes = notes.trim().slice(0, 500);
  }

  batch.set(doc(db, 'depositRequests', requestId), reqPayload);
  batch.set(doc(db, 'depositReferences', referenceKey), {
    referenceKey,
    depositRequestId: requestId,
    userId: profile.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `depositRequests/${requestId}`);
  }
}

export async function placeVpsOrder(params: {
  uid: string;
  packageId: string;
  locationId: string;
  orderType: OrderType;
  targetVpsId?: string;
  customerNotes?: string;
}): Promise<string> {
  const { uid, packageId, locationId, orderType, targetVpsId, customerNotes } = params;
  const orderId = makeId('ord');

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const pkgRef = doc(db, 'packages', packageId);
      const locRef = doc(db, 'locations', locationId);

      const [userSnap, pkgSnap, locSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(pkgRef),
        tx.get(locRef),
      ]);

      if (!userSnap.exists()) throw new Error('Customer account profile not found.');
      if (!pkgSnap.exists()) throw new Error('Selected VPS package no longer exists.');
      if (!locSnap.exists()) throw new Error('Selected location no longer exists.');

      const user = userSnap.data() as UserProfile;
      const pkg = pkgSnap.data() as VpsPackage;
      const loc = locSnap.data() as LocationNode;

      if (user.status !== 'active') throw new Error('Your account is currently suspended.');
      if (pkg.status !== 'active') throw new Error('This package is currently inactive.');
      if (!loc.verified || loc.status !== 'active') {
        throw new Error('This location is not verified or is currently unavailable.');
      }
      if (orderType !== 'new') {
        if (!targetVpsId) throw new Error('Target VPS instance is required for renewals or upgrades.');
        const vpsSnap = await tx.get(doc(db, 'vpsInstances', targetVpsId));
        if (!vpsSnap.exists() || (vpsSnap.data() as VpsInstance).userId !== uid) {
          throw new Error('Authorized VPS instance not found.');
        }
      }

      const price = roundUsd(pkg.priceUsd);
      if (user.walletBalance < price) {
        throw new Error(
          `Insufficient wallet balance (${formatCurrency(user.walletBalance)}). Add at least ${formatCurrency(
            roundUsd(price - user.walletBalance)
          )} to continue.`
        );
      }

      const newBalance = roundUsd(user.walletBalance - price);
      const txType =
        orderType === 'renewal'
          ? 'vps_renewal'
          : orderType === 'upgrade'
          ? 'vps_upgrade'
          : 'vps_purchase';

      const orderPayload: Record<string, unknown> = {
        id: orderId,
        userId: uid,
        userEmail: user.email,
        userName: user.name,
        orderType,
        packageId: pkg.id,
        packageName: pkg.name,
        category: pkg.category,
        tier: pkg.tier,
        operatingSystem: pkg.operatingSystem,
        durationDays: pkg.durationDays,
        priceUsd: price,
        locationId: loc.id,
        locationName: `${loc.city}, ${loc.state}`,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (targetVpsId) orderPayload.targetVpsId = targetVpsId;
      if (customerNotes && customerNotes.trim()) {
        orderPayload.customerNotes = customerNotes.trim().slice(0, 500);
      }

      tx.set(doc(db, 'orders', orderId), orderPayload);
      tx.set(doc(db, 'transactions', orderId), {
        id: orderId,
        userId: uid,
        userEmail: user.email,
        userName: user.name,
        type: txType,
        amount: price,
        direction: 'debit',
        balanceAfter: newBalance,
        status: 'completed',
        reference: `${pkg.name} · ${loc.city}, ${loc.state}`,
        relatedId: orderId,
        createdAt: serverTimestamp(),
      });
      tx.update(userRef, {
        walletBalance: newBalance,
        lastOrderId: orderId,
        updatedAt: serverTimestamp(),
      });
    });

    return orderId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function createSupportTicket(params: {
  profile: UserProfile;
  subject: string;
  category: TicketCategory;
  message: string;
  relatedVpsId?: string;
}): Promise<string> {
  const ticketId = makeId('tkt');
  const payload: Record<string, unknown> = {
    id: ticketId,
    userId: params.profile.uid,
    userEmail: params.profile.email,
    userName: params.profile.name,
    subject: params.subject.trim().slice(0, 160),
    category: params.category,
    message: params.message.trim().slice(0, 3000),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.relatedVpsId) payload.relatedVpsId = params.relatedVpsId;

  try {
    await setDoc(doc(db, 'tickets', ticketId), payload);
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tickets/${ticketId}`);
  }
}

export async function closeTicketByCustomer(ticketId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

// --- Admin Queries ---
export async function fetchAdminDashboardCollections() {
  try {
    const [usersSnap, packagesSnap, locationsSnap, ordersSnap, vpsSnap, depositsSnap, methodsSnap, txSnap, ticketsSnap, logsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'packages'), limit(200))),
        getDocs(query(collection(db, 'locations'), limit(100))),
        getDocs(query(collection(db, 'orders'), limit(200))),
        getDocs(query(collection(db, 'vpsInstances'), limit(200))),
        getDocs(query(collection(db, 'depositRequests'), limit(200))),
        getDocs(query(collection(db, 'paymentMethods'), limit(100))),
        getDocs(query(collection(db, 'transactions'), limit(300))),
        getDocs(query(collection(db, 'tickets'), limit(200))),
        getDocs(query(collection(db, 'auditLogs'), limit(150))),
      ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      packages: packagesSnap.docs.map((d) => d.data() as VpsPackage).sort((a, b) => a.sortOrder - b.sortOrder),
      locations: locationsSnap.docs.map((d) => d.data() as LocationNode).sort((a, b) => a.sortOrder - b.sortOrder),
      orders: ordersSnap.docs.map((d) => d.data() as VpsOrder),
      vpsInstances: vpsSnap.docs.map((d) => d.data() as VpsInstance),
      deposits: depositsSnap.docs.map((d) => d.data() as DepositRequest),
      paymentMethods: methodsSnap.docs.map((d) => d.data() as PaymentMethod).sort((a, b) => a.sortOrder - b.sortOrder),
      transactions: txSnap.docs.map((d) => d.data() as WalletTransaction),
      tickets: ticketsSnap.docs.map((d) => d.data() as SupportTicket),
      auditLogs: logsSnap.docs.map((d) => d.data() as AuditLog),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-collections');
  }
}

// --- Admin Mutations ---
export async function approveOrRejectDeposit(params: {
  requestId: string;
  decision: 'approved' | 'rejected';
  adminNote?: string;
}): Promise<void> {
  const { requestId, decision, adminNote } = params;
  const adminUid = auth.currentUser?.uid || '';
  const adminEmail = auth.currentUser?.email || '';

  try {
    await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'depositRequests', requestId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('Deposit request not found.');
      const req = reqSnap.data() as DepositRequest;

      if (req.status !== 'pending') {
        throw new Error(`Deposit request has already been ${req.status}.`);
      }

      const userRef = doc(db, 'users', req.userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('Customer profile not found.');
      const user = userSnap.data() as UserProfile;

      const cleanNote = (adminNote || '').trim().slice(0, 500);

      tx.update(reqRef, {
        status: decision,
        adminNote: cleanNote || (decision === 'approved' ? 'Verified and credited to wallet.' : 'Rejected after verification review.'),
        reviewedBy: adminUid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        const newBalance = roundUsd(user.walletBalance + req.amount);
        tx.update(userRef, {
          walletBalance: newBalance,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'transactions', requestId), {
          id: requestId,
          userId: req.userId,
          userEmail: req.userEmail,
          userName: req.userName,
          type: 'deposit',
          amount: roundUsd(req.amount),
          direction: 'credit',
          balanceAfter: newBalance,
          status: 'completed',
          reference: `${req.paymentMethodName} · ${req.reference}`,
          relatedId: requestId,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('log');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        adminId: adminUid,
        adminEmail,
        action: decision === 'approved' ? 'APPROVE_DEPOSIT' : 'REJECT_DEPOSIT',
        targetCollection: 'depositRequests',
        targetId: requestId,
        details: `${decision.toUpperCase()} deposit ${requestId} for ${req.userEmail} ($${req.amount.toFixed(2)}, ref: ${req.reference}).`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `depositRequests/${requestId}`);
  }
}

export async function deliverVpsOrder(params: {
  order: VpsOrder;
  vpsName: string;
  operatingSystem: string;
  ipAddress: string;
  username: string;
  password: string;
  port: string;
  startDate: string;
  expiryDate: string;
  status: VpsStatus;
  ram: string;
  cpu: string;
  storage: string;
  bandwidth: string;
}): Promise<string> {
  const adminUid = auth.currentUser?.uid || '';
  const adminEmail = auth.currentUser?.email || '';
  const vpsId = params.order.targetVpsId || makeId('vps');

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', params.order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');

      const vpsRef = doc(db, 'vpsInstances', vpsId);
      const existingVps = params.order.targetVpsId ? await tx.get(vpsRef) : null;

      if (existingVps && existingVps.exists()) {
        tx.update(vpsRef, {
          vpsName: params.vpsName.trim().slice(0, 100),
          operatingSystem: params.operatingSystem.trim().slice(0, 80),
          ipAddress: params.ipAddress.trim().slice(0, 64),
          username: params.username.trim().slice(0, 80),
          password: params.password.trim().slice(0, 160),
          port: params.port.trim().slice(0, 16),
          ram: params.ram.trim().slice(0, 40),
          cpu: params.cpu.trim().slice(0, 40),
          storage: params.storage.trim().slice(0, 40),
          bandwidth: params.bandwidth.trim().slice(0, 40),
          startDate: params.startDate.trim().slice(0, 40),
          expiryDate: params.expiryDate.trim().slice(0, 40),
          status: params.status,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(vpsRef, {
          id: vpsId,
          orderId: params.order.id,
          userId: params.order.userId,
          userEmail: params.order.userEmail,
          vpsName: params.vpsName.trim().slice(0, 100),
          category: params.order.category,
          operatingSystem: params.operatingSystem.trim().slice(0, 80),
          locationName: params.order.locationName,
          ipAddress: params.ipAddress.trim().slice(0, 64),
          username: params.username.trim().slice(0, 80),
          password: params.password.trim().slice(0, 160),
          port: params.port.trim().slice(0, 16),
          ram: params.ram.trim().slice(0, 40),
          cpu: params.cpu.trim().slice(0, 40),
          storage: params.storage.trim().slice(0, 40),
          bandwidth: params.bandwidth.trim().slice(0, 40),
          startDate: params.startDate.trim().slice(0, 40),
          expiryDate: params.expiryDate.trim().slice(0, 40),
          status: params.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(orderRef, {
        status: 'delivered',
        deliveredVpsId: vpsId,
        updatedAt: serverTimestamp(),
      });

      const logId = makeId('log');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        adminId: adminUid,
        adminEmail,
        action: 'MANUAL_VPS_DELIVERY',
        targetCollection: 'vpsInstances',
        targetId: vpsId,
        details: `Delivered VPS ${params.vpsName} (${params.ipAddress}) for order ${params.order.id} to ${params.order.userEmail}.`,
        createdAt: serverTimestamp(),
      });
    });

    return vpsId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `vpsInstances/${vpsId}`);
  }
}

export async function updateVpsInstanceAdmin(vps: VpsInstance): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'vpsInstances', vps.id), {
      vpsName: vps.vpsName,
      operatingSystem: vps.operatingSystem,
      ipAddress: vps.ipAddress,
      username: vps.username,
      password: vps.password,
      port: vps.port,
      startDate: vps.startDate,
      expiryDate: vps.expiryDate,
      status: vps.status,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'UPDATE_VPS_INSTANCE',
      targetCollection: 'vpsInstances',
      targetId: vps.id,
      details: `Updated VPS ${vps.vpsName} (${vps.status}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vpsInstances/${vps.id}`);
  }
}

export async function updateOrderStatusAdmin(order: VpsOrder, nextStatus: 'provisioning' | 'cancelled'): Promise<void> {
  const adminUid = auth.currentUser?.uid || '';
  const adminEmail = auth.currentUser?.email || '';

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'orders', order.id);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const currentOrder = orderSnap.data() as VpsOrder;
      if (currentOrder.status === 'delivered' || currentOrder.status === 'cancelled') {
        throw new Error(`Order is already ${currentOrder.status}.`);
      }

      tx.update(orderRef, {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'cancelled') {
        const userRef = doc(db, 'users', order.userId);
        const userSnap = await tx.get(userRef);
        if (userSnap.exists()) {
          const user = userSnap.data() as UserProfile;
          const refundedBalance = roundUsd(user.walletBalance + order.priceUsd);
          tx.update(userRef, {
            walletBalance: refundedBalance,
            updatedAt: serverTimestamp(),
          });
          const txId = makeId('ref');
          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            userId: order.userId,
            userEmail: order.userEmail,
            userName: order.userName,
            type: 'refund',
            amount: roundUsd(order.priceUsd),
            direction: 'credit',
            balanceAfter: refundedBalance,
            status: 'completed',
            reference: `Order cancelled refund · ${order.packageName}`,
            relatedId: order.id,
            createdAt: serverTimestamp(),
          });
        }
      }

      const logId = makeId('log');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        adminId: adminUid,
        adminEmail,
        action: nextStatus === 'cancelled' ? 'CANCEL_ORDER_REFUND' : 'MARK_ORDER_PROVISIONING',
        targetCollection: 'orders',
        targetId: order.id,
        details: `Order ${order.id} set to ${nextStatus} for ${order.userEmail}.`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// --- Admin Package CRUD ---
export async function savePackageAdmin(pkg: Omit<VpsPackage, 'updatedAt'>): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'packages', pkg.id), {
      ...pkg,
      priceUsd: roundUsd(pkg.priceUsd),
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'SAVE_VPS_PACKAGE',
      targetCollection: 'packages',
      targetId: pkg.id,
      details: `Saved package ${pkg.name} (${pkg.durationLabel} · $${pkg.priceUsd} · ${pkg.status}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `packages/${pkg.id}`);
  }
}

export async function deletePackageAdmin(packageId: string, name: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'packages', packageId));
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'DELETE_VPS_PACKAGE',
      targetCollection: 'packages',
      targetId: packageId,
      details: `Deleted package ${name}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `packages/${packageId}`);
  }
}

// --- Admin Location CRUD ---
export async function saveLocationAdmin(loc: Omit<LocationNode, 'updatedAt'>): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'locations', loc.id), {
      ...loc,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'SAVE_LOCATION',
      targetCollection: 'locations',
      targetId: loc.id,
      details: `Saved location ${loc.city}, ${loc.state} (verified=${loc.verified}, status=${loc.status}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `locations/${loc.id}`);
  }
}

export async function deleteLocationAdmin(locationId: string, label: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'locations', locationId));
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'DELETE_LOCATION',
      targetCollection: 'locations',
      targetId: locationId,
      details: `Deleted location ${label}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `locations/${locationId}`);
  }
}

// --- Admin Payment Methods CRUD + Logo Upload + Reorder ---
export async function uploadPaymentMethodLogo(file: File, methodId: string): Promise<string> {
  // First attempt Firebase Storage upload; fall back cleanly to compressed image data URI if bucket/CORS isn't configured
  try {
    const storageRef = ref(storage, `payment-logos/${methodId}-${Date.now()}`);
    await uploadBytes(storageRef, file);
    const url = await getDownloadURL(storageRef);
    return url;
  } catch {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image format.'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxDim = 160;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable.'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png', 0.9);
          resolve(dataUrl);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }
}

export async function savePaymentMethodAdmin(method: Omit<PaymentMethod, 'updatedAt'>): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'paymentMethods', method.id), {
      ...method,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'SAVE_PAYMENT_METHOD',
      targetCollection: 'paymentMethods',
      targetId: method.id,
      details: `Saved payment method ${method.name} (${method.status}, min=$${method.minDeposit}, max=$${method.maxDeposit}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `paymentMethods/${method.id}`);
  }
}

export async function reorderPaymentMethodsAdmin(orderedMethods: PaymentMethod[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    orderedMethods.forEach((m, index) => {
      batch.update(doc(db, 'paymentMethods', m.id), {
        sortOrder: index + 1,
        updatedAt: serverTimestamp(),
      });
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'REORDER_PAYMENT_METHODS',
      targetCollection: 'paymentMethods',
      targetId: 'batch',
      details: `Reordered ${orderedMethods.length} payment methods.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'paymentMethods');
  }
}

export async function deletePaymentMethodAdmin(methodId: string, name: string): Promise<void> {
  // Check dependent depositRequests before deletion
  const depSnap = await getDocs(
    query(collection(db, 'depositRequests'), where('paymentMethodId', '==', methodId), limit(1))
  );
  if (!depSnap.empty) {
    throw new Error(
      `Cannot delete "${name}" because customer deposit records depend on it. Set it to Inactive instead.`
    );
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'paymentMethods', methodId));
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'DELETE_PAYMENT_METHOD',
      targetCollection: 'paymentMethods',
      targetId: methodId,
      details: `Deleted payment method ${name} (no dependent records).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `paymentMethods/${methodId}`);
  }
}

// --- Admin User & Ticket Management ---
export async function updateUserStatusAdmin(user: UserProfile, status: 'active' | 'suspended'): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      status,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'UPDATE_USER_STATUS',
      targetCollection: 'users',
      targetId: user.uid,
      details: `Set account status of ${user.email} to ${status}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function toggleUserAdminRole(user: UserProfile, makeAdmin: boolean): Promise<void> {
  if (user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && makeAdmin) {
    throw new Error(`Only ${ADMIN_EMAIL} is authorized as system administrator.`);
  }
  if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() && !makeAdmin) {
    throw new Error('Cannot revoke primary system administrator role.');
  }
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      role: 'customer',
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'admins', user.uid));
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'REVOKE_ADMIN_ROLE',
      targetCollection: 'users',
      targetId: user.uid,
      details: `Normalized non-primary account ${user.email} to customer role.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function replyToTicketAdmin(ticketId: string, adminReply: string, status: TicketStatus): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tickets', ticketId), {
      adminReply: adminReply.trim().slice(0, 3000),
      status,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || '',
      action: 'REPLY_SUPPORT_TICKET',
      targetCollection: 'tickets',
      targetId: ticketId,
      details: `Updated ticket ${ticketId} status to ${status}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

// --- Total Users Management (Admin-Controlled Manual Metric) ---
export const DEFAULT_DASHBOARD_STATS: Omit<DashboardStatsConfig, 'updatedAt'> = {
  manualTotalUsers: 0,
  updatedBy: ADMIN_EMAIL,
};

function sanitizeStatInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100000000, Math.max(0, Math.floor(value)));
}

export async function fetchDashboardStatsConfig(): Promise<DashboardStatsConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'dashboardStats', 'global'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<DashboardStatsConfig>;
    if (typeof data.manualTotalUsers !== 'number') return null;
    return data as DashboardStatsConfig;
  } catch {
    return null;
  }
}

export async function saveManualTotalUsersConfig(manualTotalUsers: number): Promise<DashboardStatsConfig> {
  const cleanCount = sanitizeStatInt(manualTotalUsers);
  const payload = {
    manualTotalUsers: cleanCount,
    updatedBy: (auth.currentUser?.email || ADMIN_EMAIL).slice(0, 160),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'dashboardStats', 'global'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    const logId = makeId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      adminId: auth.currentUser?.uid || '',
      adminEmail: auth.currentUser?.email || ADMIN_EMAIL,
      action: 'UPDATE_TOTAL_USERS',
      targetCollection: 'dashboardStats',
      targetId: 'global',
      details: `Updated displayed Total Users count to ${cleanCount.toLocaleString()}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, updatedAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'dashboardStats/global');
  }
}

