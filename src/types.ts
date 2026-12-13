export type UserRole = 'customer' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type ServiceCategory = 'Windows VPS' | 'Linux VPS' | 'Residential RDP';
export type PackageTier = 'Starter' | 'Professional' | 'Premium';
export type DurationDays = 1 | 7 | 15 | 30;
export type RecordStatus = 'active' | 'inactive';
export type DepositStatus = 'pending' | 'approved' | 'rejected';
export type OrderType = 'new' | 'renewal' | 'upgrade';
export type OrderStatus = 'pending' | 'provisioning' | 'delivered' | 'cancelled';
export type VpsStatus = 'active' | 'expiring_soon' | 'expired' | 'suspended';
export type TransactionType = 'deposit' | 'vps_purchase' | 'vps_renewal' | 'vps_upgrade' | 'refund';
export type TransactionDirection = 'credit' | 'debit';
export type TicketCategory = 'provisioning' | 'billing' | 'technical' | 'upgrade' | 'general';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  walletBalance: number;
  lastOrderId?: string;
  phone?: string;
  company?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface LocationNode {
  id: string;
  city: string;
  state: string;
  regionCode: string;
  ispType: string;
  verified: boolean;
  verificationNote?: string;
  latencyTarget?: string;
  status: RecordStatus;
  sortOrder: number;
  updatedAt: unknown;
}

export interface VpsPackage {
  id: string;
  category: ServiceCategory;
  tier: PackageTier;
  name: string;
  priceUsd: number;
  ram: string;
  cpu: string;
  storage: string;
  bandwidth: string;
  operatingSystem: string;
  durationDays: DurationDays;
  durationLabel: string;
  availableLocationIds: string[];
  status: RecordStatus;
  sortOrder: number;
  updatedAt: unknown;
}

export interface PaymentMethod {
  id: string;
  name: string;
  type: string;
  logoUrl: string;
  instructions: string;
  minDeposit: number;
  maxDeposit: number;
  isDemo: boolean;
  status: RecordStatus;
  sortOrder: number;
  updatedAt: unknown;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  paymentMethodId: string;
  paymentMethodName: string;
  amount: number;
  reference: string;
  referenceKey: string;
  notes?: string;
  status: DepositStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface VpsOrder {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  orderType: OrderType;
  targetVpsId?: string;
  packageId: string;
  packageName: string;
  category: ServiceCategory;
  tier: PackageTier;
  operatingSystem: string;
  durationDays: number;
  priceUsd: number;
  locationId: string;
  locationName: string;
  status: OrderStatus;
  customerNotes?: string;
  deliveredVpsId?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface VpsInstance {
  id: string;
  orderId: string;
  userId: string;
  userEmail: string;
  vpsName: string;
  category: string;
  operatingSystem: string;
  locationName: string;
  ipAddress: string;
  username: string;
  password: string;
  port: string;
  ram: string;
  cpu: string;
  storage: string;
  bandwidth: string;
  startDate: string;
  expiryDate: string;
  status: VpsStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: TransactionType;
  amount: number;
  direction: TransactionDirection;
  balanceAfter: number;
  status: 'completed' | 'reversed';
  reference: string;
  relatedId: string;
  createdAt: unknown;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  subject: string;
  category: TicketCategory;
  relatedVpsId?: string;
  message: string;
  adminReply?: string;
  status: TicketStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
  createdAt: unknown;
}

export interface SiteSettings {
  brandName: string;
  heroTitle: string;
  heroSubtitle: string;
  supportEmail: string;
  sandboxModeNotice: string;
  termsSummary: string;
  privacySummary: string;
  updatedAt: unknown;
}

export interface DashboardStatsConfig {
  manualTotalUsers: number;
  updatedBy: string;
  updatedAt: unknown;
}

// Validation limits synchronized with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  NAME_MAX: 100,
  EMAIL_MAX: 160,
  PHONE_MAX: 40,
  COMPANY_MAX: 100,
  REF_MIN: 3,
  REF_MAX: 120,
  NOTES_MAX: 500,
  INSTRUCTIONS_MAX: 2000,
  SUBJECT_MAX: 160,
  MESSAGE_MAX: 3000,
  LOGO_URL_MAX: 200000,
} as const;
