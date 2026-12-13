import type { DurationDays, LocationNode, PaymentMethod, SiteSettings, VpsPackage } from '../types';

export const INITIAL_LOCATIONS: Omit<LocationNode, 'updatedAt'>[] = [
  {
    id: 'loc-nyc-01',
    city: 'New York',
    state: 'NY',
    regionCode: 'us-nyc-01',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Manhattan & Secaucus peering.',
    latencyTarget: '14 ms East',
    status: 'active',
    sortOrder: 1,
  },
  {
    id: 'loc-lax-01',
    city: 'Los Angeles',
    state: 'CA',
    regionCode: 'us-lax-01',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — SoCal metro fiber hub.',
    latencyTarget: '16 ms West',
    status: 'active',
    sortOrder: 2,
  },
  {
    id: 'loc-chi-01',
    city: 'Chicago',
    state: 'IL',
    regionCode: 'us-chi-01',
    ispType: 'Clean Residential Broadband ASN',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Midwest Equinix corridor.',
    latencyTarget: '19 ms Central',
    status: 'active',
    sortOrder: 3,
  },
  {
    id: 'loc-mia-01',
    city: 'Miami',
    state: 'FL',
    regionCode: 'us-mia-01',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Southeast coastal gateway.',
    latencyTarget: '21 ms South',
    status: 'active',
    sortOrder: 4,
  },
  {
    id: 'loc-dal-01',
    city: 'Dallas',
    state: 'TX',
    regionCode: 'us-dal-01',
    ispType: 'Clean Residential Broadband ASN',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — DFW carrier hotel.',
    latencyTarget: '18 ms Central',
    status: 'active',
    sortOrder: 5,
  },
  {
    id: 'loc-atl-01',
    city: 'Atlanta',
    state: 'GA',
    regionCode: 'us-atl-01',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Southeast metro backbone.',
    latencyTarget: '20 ms East',
    status: 'active',
    sortOrder: 6,
  },
  {
    id: 'loc-sea-01',
    city: 'Seattle',
    state: 'WA',
    regionCode: 'us-sea-01',
    ispType: 'Tier-1 Residential Fiber ISP',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Pacific Northwest fiber ring.',
    latencyTarget: '17 ms West',
    status: 'active',
    sortOrder: 7,
  },
  {
    id: 'loc-hou-01',
    city: 'Houston',
    state: 'TX',
    regionCode: 'us-hou-01',
    ispType: 'Clean Residential Broadband ASN',
    verified: true,
    verificationNote: 'Verified lawful residential IP subnet allocation — Gulf Coast metro node.',
    latencyTarget: '21 ms Central',
    status: 'active',
    sortOrder: 8,
  },
];

const ALL_LOC_IDS = INITIAL_LOCATIONS.map((l) => l.id);

const DURATIONS: { days: DurationDays; label: string; multiplier: number }[] = [
  { days: 1, label: '1 Day', multiplier: 0.14 },
  { days: 7, label: '7 Days', multiplier: 0.36 },
  { days: 15, label: '15 Days', multiplier: 0.62 },
  { days: 30, label: '30 Days', multiplier: 1 },
];

const BASE_PLANS: Array<{
  slug: string;
  category: VpsPackage['category'];
  tier: VpsPackage['tier'];
  name: string;
  baseMonthly: number;
  ram: string;
  cpu: string;
  storage: string;
  bandwidth: string;
  operatingSystem: string;
}> = [
  {
    slug: 'win-starter',
    category: 'Windows VPS',
    tier: 'Starter',
    name: 'Windows Residential Starter',
    baseMonthly: 39,
    ram: '4 GB DDR5',
    cpu: '2 vCPU EPYC',
    storage: '60 GB NVMe',
    bandwidth: '3 TB Unmetered 1 Gbps',
    operatingSystem: 'Windows Server 2022',
  },
  {
    slug: 'win-pro',
    category: 'Windows VPS',
    tier: 'Professional',
    name: 'Windows Residential Pro',
    baseMonthly: 69,
    ram: '8 GB DDR5',
    cpu: '4 vCPU EPYC',
    storage: '120 GB NVMe',
    bandwidth: '5 TB Unmetered 1 Gbps',
    operatingSystem: 'Windows Server 2022 / Win 11 Pro',
  },
  {
    slug: 'win-prem',
    category: 'Windows VPS',
    tier: 'Premium',
    name: 'Windows Residential Enterprise',
    baseMonthly: 119,
    ram: '16 GB DDR5',
    cpu: '8 vCPU EPYC',
    storage: '240 GB NVMe',
    bandwidth: '10 TB Dedicated 10 Gbps',
    operatingSystem: 'Windows Server 2022 Datacenter',
  },
  {
    slug: 'lin-starter',
    category: 'Linux VPS',
    tier: 'Starter',
    name: 'Linux Residential Starter',
    baseMonthly: 29,
    ram: '4 GB DDR5',
    cpu: '2 vCPU EPYC',
    storage: '50 GB NVMe',
    bandwidth: '3 TB Unmetered 1 Gbps',
    operatingSystem: 'Ubuntu 24.04 LTS / Debian 12',
  },
  {
    slug: 'lin-pro',
    category: 'Linux VPS',
    tier: 'Professional',
    name: 'Linux Residential Pro',
    baseMonthly: 55,
    ram: '8 GB DDR5',
    cpu: '4 vCPU EPYC',
    storage: '100 GB NVMe',
    bandwidth: '6 TB Unmetered 1 Gbps',
    operatingSystem: 'Ubuntu 24.04 LTS / AlmaLinux 9',
  },
  {
    slug: 'lin-prem',
    category: 'Linux VPS',
    tier: 'Premium',
    name: 'Linux Residential Enterprise',
    baseMonthly: 99,
    ram: '16 GB DDR5',
    cpu: '8 vCPU EPYC',
    storage: '200 GB NVMe',
    bandwidth: '12 TB Dedicated 10 Gbps',
    operatingSystem: 'Ubuntu 24.04 LTS / Rocky 9',
  },
  {
    slug: 'rdp-starter',
    category: 'Residential RDP',
    tier: 'Starter',
    name: 'Residential RDP Starter',
    baseMonthly: 45,
    ram: '4 GB DDR5',
    cpu: '2 vCPU Dedicated',
    storage: '80 GB NVMe',
    bandwidth: 'Unmetered Residential ISP',
    operatingSystem: 'Windows 11 Residential Desktop',
  },
  {
    slug: 'rdp-pro',
    category: 'Residential RDP',
    tier: 'Professional',
    name: 'Residential RDP Pro',
    baseMonthly: 79,
    ram: '8 GB DDR5',
    cpu: '4 vCPU Dedicated',
    storage: '150 GB NVMe',
    bandwidth: 'Unmetered Residential ISP',
    operatingSystem: 'Windows 11 Pro Desktop',
  },
  {
    slug: 'rdp-prem',
    category: 'Residential RDP',
    tier: 'Premium',
    name: 'Residential RDP Dedicated',
    baseMonthly: 139,
    ram: '16 GB DDR5',
    cpu: '8 vCPU Dedicated',
    storage: '300 GB NVMe',
    bandwidth: 'Priority Fiber Residential ISP',
    operatingSystem: 'Windows 11 Pro / Server 2022',
  },
];

export const INITIAL_PACKAGES: Omit<VpsPackage, 'updatedAt'>[] = BASE_PLANS.flatMap(
  (plan, planIdx) =>
    DURATIONS.map((dur, durIdx) => ({
      id: `pkg-${plan.slug}-${dur.days}d`,
      category: plan.category,
      tier: plan.tier,
      name: plan.name,
      priceUsd: Math.max(4, Math.round(plan.baseMonthly * dur.multiplier)),
      ram: plan.ram,
      cpu: plan.cpu,
      storage: plan.storage,
      bandwidth: plan.bandwidth,
      operatingSystem: plan.operatingSystem,
      durationDays: dur.days,
      durationLabel: dur.label,
      availableLocationIds: ALL_LOC_IDS,
      status: 'active',
      sortOrder: planIdx * 10 + durIdx + 1,
    }))
);

export const DEFAULT_SANDBOX_LOGO_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" fill="none"><rect width="96" height="96" rx="20" fill="#0F172A"/><rect x="8" y="8" width="80" height="80" rx="14" stroke="#3B82F6" stroke-opacity="0.45" stroke-width="2"/><path d="M28 48H68M48 28V68" stroke="#60A5FA" stroke-width="4" stroke-linecap="round"/><circle cx="48" cy="48" r="14" stroke="#A78BFA" stroke-width="3"/></svg>`
  );

export const INITIAL_PAYMENT_METHODS: Omit<PaymentMethod, 'updatedAt'>[] = [
  {
    id: 'pm-sandbox-demo',
    name: 'Sandbox / Demo Transfer',
    type: 'demo_sandbox',
    logoUrl: DEFAULT_SANDBOX_LOGO_SVG,
    instructions:
      'Development & Testing Mode: Enter a unique sandbox payment reference (for example DEMO-TXN-2026-001) and submit your deposit request. An administrator will verify and approve the request before crediting your wallet balance.',
    minDeposit: 5,
    maxDeposit: 5000,
    isDemo: true,
    status: 'active',
    sortOrder: 1,
  },
];

export const DEFAULT_SITE_SETTINGS: Omit<SiteSettings, 'updatedAt'> = {
  brandName: 'USA Residential Cloud',
  heroTitle: 'Dedicated USA Residential IP Servers Engineered for Clean Connectivity',
  heroSubtitle:
    'Deploy Windows VPS, Linux VPS, and Residential RDP nodes across verified US metro fiber hubs with atomic wallet billing and dedicated engineer provisioning.',
  supportEmail: 'support@usaresidentialcloud.com',
  sandboxModeNotice:
    'Sandbox Billing Active: Deposits submitted through Sandbox / Demo Transfer require administrator review before wallet funds are credited.',
  termsSummary:
    'USA Residential Cloud provides lawful dedicated Windows VPS, Linux VPS, and Residential RDP infrastructure across verified United States IP allocations. Customers are strictly prohibited from unauthorized network scanning, spam, malware distribution, or unlawful activity. All wallet deposits are non-transferable and subject to verification prior to credit. Manual VPS provisioning typically completes within standard operational windows after order confirmation.',
  privacySummary:
    'We collect only account identity, billing ledger references, and operational support communications required to provision and secure your virtual private servers. Dedicated VPS credentials are stored strictly for authorized owner and administrator provisioning access. Payment references and audit logs are retained for financial integrity and compliance.',
};
