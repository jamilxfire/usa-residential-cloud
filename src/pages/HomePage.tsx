import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cpu,
  Globe2,
  HardDrive,
  Lock,
  Mail,
  MapPin,
  Menu,
  Monitor,
  Network,
  Server,
  Shield,
  Terminal,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatedRackVisual } from '../components/AnimatedRackVisual';
import { DEFAULT_SITE_SETTINGS, INITIAL_LOCATIONS, INITIAL_PACKAGES } from '../lib/catalogSeed';
import { fetchActivePackages, fetchSiteSettings, fetchVerifiedLocations, formatCurrency } from '../lib/dbService';
import type { DurationDays, LocationNode, ServiceCategory, SiteSettings, VpsPackage } from '../types';

interface HomePageProps {
  isAuthenticated: boolean;
  isAdmin: boolean;
  onOpenAuth: (mode?: 'login' | 'signup') => void;
  onOpenDashboard: () => void;
  onLogout: () => void;
  onSelectPackageForOrder: (pkg: VpsPackage) => void;
}

const CATEGORIES: ServiceCategory[] = ['Windows VPS', 'Linux VPS', 'Residential RDP'];
const DURATIONS: { days: DurationDays; label: string }[] = [
  { days: 1, label: '1 Day' },
  { days: 7, label: '7 Days' },
  { days: 15, label: '15 Days' },
  { days: 30, label: '30 Days' },
];

const FAQS = [
  {
    q: 'Are your IP addresses genuinely residential and lawfully verified?',
    a: 'Yes. We only list and provision United States metro locations where lawful residential IP allocations have been verified with our carrier partners. Unverified or inactive cities are automatically hidden from public view.',
  },
  {
    q: 'How does wallet billing and VPS delivery work?',
    a: 'Customers fund their account wallet through an admin-approved payment method first. When you order a VPS or RDP package, your wallet is debited atomically and our infrastructure engineers manually provision and verify your dedicated node before delivering credentials to your My VPS portal.',
  },
  {
    q: 'What is the difference between Windows VPS, Linux VPS, and Residential RDP?',
    a: 'Windows VPS delivers full Administrator access on Windows Server 2022 for enterprise tools and automation. Linux VPS runs clean Ubuntu, Debian, or AlmaLinux distributions with root SSH access. Residential RDP provides a tuned Windows desktop session routed over clean residential ISP connectivity.',
  },
  {
    q: 'Can I renew or upgrade an active VPS using my wallet balance?',
    a: 'Yes. From your My VPS page, you can submit a renewal or upgrade order at any time using your available wallet funds, and administrators apply the extension or resource upgrade directly to your instance.',
  },
];

export function HomePage({
  isAuthenticated,
  isAdmin,
  onOpenAuth,
  onOpenDashboard,
  onLogout,
  onSelectPackageForOrder,
}: HomePageProps) {
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory>('Windows VPS');
  const [selectedDuration, setSelectedDuration] = useState<DurationDays>(30);
  const [locations, setLocations] = useState<LocationNode[]>(
    INITIAL_LOCATIONS.map((l) => ({ ...l, updatedAt: null }))
  );
  const [packages, setPackages] = useState<VpsPackage[]>(
    INITIAL_PACKAGES.map((p) => ({ ...p, updatedAt: null }))
  );
  const [settings, setSettings] = useState<Omit<SiteSettings, 'updatedAt'>>(DEFAULT_SITE_SETTINGS);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const [locs, pkgs, site] = await Promise.all([
          fetchVerifiedLocations().catch(() => []),
          fetchActivePackages().catch(() => []),
          fetchSiteSettings().catch(() => null),
        ]);
        if (!active) return;
        if (locs.length > 0) setLocations(locs);
        if (pkgs.length > 0) setPackages(pkgs);
        if (site) setSettings(site);
      } catch {
        // Fallback to initial verified catalog if database is not yet seeded by admin
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  const visiblePackages = useMemo(() => {
    return packages.filter(
      (pkg) =>
        pkg.status === 'active' &&
        pkg.category === selectedCategory &&
        pkg.durationDays === selectedDuration
    );
  }, [packages, selectedCategory, selectedDuration]);

  const verifiedLocations = useMemo(() => {
    return locations.filter((loc) => loc.verified && loc.status === 'active');
  }, [locations]);

  return (
    <div className="min-h-screen bg-transparent text-slate-100">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-blue-900/50 bg-[#02040A]/75 backdrop-blur-xl">
        <div className="dc-neon-line absolute inset-x-0 bottom-0 opacity-65" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display hover:text-cyan-200 transition-colors"
          >
            {settings.brandName}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#services" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Services
            </a>
            <a href="#locations" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Locations
            </a>
            <a href="#how-it-works" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#faq" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className={`px-3.5 py-2 rounded-lg text-white text-sm font-semibold whitespace-nowrap shrink-0 ${
                    isAdmin ? 'dc-btn-purple' : 'dc-btn-primary'
                  }`}
                >
                  {isAdmin ? 'Admin Dashboard' : 'Dashboard'}
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-lg dc-btn-ghost text-sm font-medium whitespace-nowrap shrink-0"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3.5 py-2 rounded-lg dc-btn-ghost text-sm font-medium whitespace-nowrap shrink-0"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  Sign Up
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg dc-btn-ghost text-slate-300"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-blue-900/60 px-4 py-3 bg-[#050917]/95 backdrop-blur-xl flex flex-col gap-2 text-sm text-slate-300">
            <a href="#services" onClick={() => setMobileMenuOpen(false)} className="py-2 hover:text-cyan-300">
              Services
            </a>
            <a href="#locations" onClick={() => setMobileMenuOpen(false)} className="py-2 hover:text-cyan-300">
              Locations
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-2 hover:text-cyan-300">
              How It Works
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="py-2 hover:text-cyan-300">
              FAQ
            </a>
            <div className="dc-neon-line my-1" />
            {isAuthenticated ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenDashboard();
                  }}
                  className={`flex-1 py-2 px-3 rounded-lg text-white text-sm font-semibold ${
                    isAdmin ? 'dc-btn-purple' : 'dc-btn-primary'
                  }`}
                >
                  {isAdmin ? 'Admin Dashboard' : 'Dashboard'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout();
                  }}
                  className="py-2 px-3.5 rounded-lg dc-btn-ghost text-sm font-medium"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="flex-1 py-2 px-3 rounded-lg dc-btn-ghost text-sm font-medium"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('signup');
                  }}
                  className="flex-1 py-2 px-3 rounded-lg dc-btn-primary text-white text-sm font-semibold"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-blue-900/50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24">
            <div className="grid lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="text-sm font-medium text-cyan-300 mb-3">
                  Verified US Metro Residential Infrastructure · Windows, Linux &amp; RDP
                </p>
                <h1 className="text-[clamp(2.25rem,4vw,3.65rem)] font-bold tracking-tight text-white leading-[1.1] text-balance mb-5">
                  {settings.heroTitle}
                </h1>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mb-8">
                  {settings.heroSubtitle}
                </p>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => (isAuthenticated ? onOpenDashboard() : onOpenAuth('signup'))}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg dc-btn-primary text-white text-sm font-semibold whitespace-nowrap"
                  >
                    {isAuthenticated ? 'Open Control Portal' : 'Create Account & Deploy'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#services"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg dc-btn-ghost text-sm font-medium whitespace-nowrap"
                  >
                    Explore VPS Plans
                  </a>
                </div>

                <div className="mt-10 pt-8 border-t border-blue-900/50 grid grid-cols-2 sm:grid-cols-4 gap-6">
                  <div>
                    <p className="text-2xl font-bold text-cyan-300 tabular-nums">{verifiedLocations.length}</p>
                    <p className="text-xs text-slate-400 mt-1">Verified US Cities</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-white tabular-nums">1–30 Days</p>
                    <p className="text-xs text-slate-400 mt-1">Flexible Term Cycles</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-white tabular-nums">NVMe Gen4</p>
                    <p className="text-xs text-slate-400 mt-1">Dedicated Storage</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-violet-300 tabular-nums">100% QA</p>
                    <p className="text-xs text-slate-400 mt-1">Manual Provisioning</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-5">
                <div className="relative rounded-2xl overflow-hidden dc-glass-elevated dc-neon-border aspect-[16/10] lg:flex-1 min-h-[220px]">
                  <img
                    src="/src/assets/images/hero_datacenter_rack_1797140216749.jpg"
                    alt="USA Residential Cloud enterprise data center rack corridor"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#02040A]/92 via-[#040814]/30 to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                    <span>Tier-4 Carrier-Neutral Colocation</span>
                    <span className="font-mono text-cyan-300">IPv4 Residential</span>
                  </div>
                </div>
                <AnimatedRackVisual verifiedLocationsCount={verifiedLocations.length} />
              </div>
            </div>
          </div>
        </section>

        {/* VPS Services Section */}
        <section id="services" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-b border-blue-900/50">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-sm font-medium text-cyan-300 mb-2">Compute &amp; Remote Desktop</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight text-balance">
                Windows VPS, Linux VPS, and Residential RDP
              </h2>
              <p className="text-slate-400 mt-2 max-w-2xl">
                Choose your operating environment and billing cycle. Every deployment runs on isolated KVM compute with verified US residential IP routing.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {/* Category Segmented Tabs */}
              <div className="inline-flex p-1 rounded-xl bg-[#040814]/90 border border-blue-900/60">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      selectedCategory === cat
                        ? 'dc-btn-primary text-white'
                        : 'text-slate-400 hover:text-cyan-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Duration Segmented Tabs */}
              <div className="inline-flex p-1 rounded-xl bg-[#040814]/90 border border-blue-900/60">
                {DURATIONS.map((dur) => (
                  <button
                    key={dur.days}
                    type="button"
                    onClick={() => setSelectedDuration(dur.days)}
                    className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      selectedDuration === dur.days
                        ? 'dc-btn-purple text-white'
                        : 'text-slate-400 hover:text-violet-200'
                    }`}
                  >
                    {dur.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visiblePackages.length === 0 ? (
            <div className="dc-glass rounded-2xl p-10 text-center text-slate-400">
              No active packages configured for {selectedCategory} ({selectedDuration} Days).
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-6">
              {visiblePackages.map((pkg) => {
                const isFeatured = pkg.tier === 'Professional';
                return (
                  <div
                    key={pkg.id}
                    className={`rounded-2xl p-6 flex flex-col justify-between transition-all hover:-translate-y-1 ${
                      isFeatured
                        ? 'dc-glass-elevated dc-neon-border dc-light-reflection'
                        : 'dc-glass'
                    }`}
                  >
                    <div className="relative z-10">
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                        <span className={`font-medium ${isFeatured ? 'text-cyan-300' : 'text-blue-400'}`}>
                          {pkg.tier} Tier
                        </span>
                        <span>{pkg.durationLabel}</span>
                      </div>

                      <h3 className="text-xl font-bold text-white mb-2">{pkg.name}</h3>
                      <p className="text-xs text-slate-400 mb-5">
                        {pkg.category} · {pkg.operatingSystem}
                      </p>

                      <div className="flex items-baseline gap-1.5 pb-5 mb-5 border-b border-blue-900/60">
                        <span className="text-4xl font-bold text-white tabular-nums">
                          {formatCurrency(pkg.priceUsd)}
                        </span>
                        <span className="text-sm text-slate-400">/ {pkg.durationLabel}</span>
                      </div>

                      <dl className="space-y-3 text-sm mb-6">
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-slate-400 flex items-center gap-2">
                            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
                            Processor
                          </dt>
                          <dd className="font-mono text-slate-200 text-right">{pkg.cpu}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-slate-400 flex items-center gap-2">
                            <Server className="w-4 h-4 text-blue-400 shrink-0" />
                            Memory
                          </dt>
                          <dd className="font-mono text-slate-200 text-right">{pkg.ram}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-slate-400 flex items-center gap-2">
                            <HardDrive className="w-4 h-4 text-violet-400 shrink-0" />
                            Storage
                          </dt>
                          <dd className="font-mono text-slate-200 text-right">{pkg.storage}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-slate-400 flex items-center gap-2">
                            <Network className="w-4 h-4 text-cyan-400 shrink-0" />
                            Bandwidth
                          </dt>
                          <dd className="font-mono text-slate-200 text-right">{pkg.bandwidth}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-slate-400 flex items-center gap-2">
                            <Monitor className="w-4 h-4 text-blue-400 shrink-0" />
                            OS Image
                          </dt>
                          <dd className="text-slate-200 text-right truncate max-w-[175px]">{pkg.operatingSystem}</dd>
                        </div>
                      </dl>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPackageForOrder(pkg)}
                      className={`relative z-10 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                        isFeatured ? 'dc-btn-primary text-white' : 'dc-btn-ghost'
                      }`}
                    >
                      Deploy {pkg.tier} Node
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Verified USA Locations */}
        <section id="locations" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-b border-blue-900/50">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between">
              <div>
                <p className="text-sm font-medium text-cyan-300 mb-2">Lawfully Verified Network</p>
                <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight text-balance mb-4">
                  Available Verified USA Locations
                </h2>
                <p className="text-slate-400 mb-8">
                  We publish and provision only metro hubs where residential IP routing availability has passed lawful carrier verification.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                {verifiedLocations.map((loc) => (
                  <div
                    key={loc.id}
                    className="dc-glass rounded-xl p-4 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-white">
                          {loc.city}, {loc.state}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">{loc.ispType}</p>
                      </div>
                      <MapPin className="w-4 h-4 text-cyan-400 shrink-0 mt-1" />
                    </div>
                    <div className="pt-2 border-t border-blue-900/50 flex items-center justify-between text-xs text-slate-400">
                      <span className="font-mono text-cyan-300">{loc.regionCode}</span>
                      <span>Verified · {loc.latencyTarget || 'US Metro'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col">
              <div className="relative rounded-2xl overflow-hidden dc-glass-elevated dc-neon-border h-full min-h-[340px]">
                <img
                  src="/src/assets/images/residential_network_atlas_1797140218331.jpg"
                  alt="United States verified fiber-optic residential network map"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#02040A]/92 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
                  <span>Coast-to-Coast Tier-1 US Metro Peering</span>
                  <span className="font-mono text-cyan-300">{verifiedLocations.length} Active Regions</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Why Choose Us */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-b border-blue-900/50">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5">
              <div className="relative rounded-2xl overflow-hidden dc-glass-elevated dc-neon-border h-full min-h-[300px]">
                <img
                  src="/src/assets/images/datacenter_node_preview_1797140218124.jpg"
                  alt="Enterprise blade servers and fiber interconnects"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#02040A]/92 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 text-xs text-slate-200">
                  Dedicated Bare-Metal Hypervisors · Zero Overselling
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-medium text-cyan-300 mb-2">Infrastructure Standards</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight text-balance mb-6">
                Why Choose USA Residential Cloud
              </h2>

              <div className="grid sm:grid-cols-2 gap-6">
                <div className="dc-glass rounded-xl p-5">
                  <Globe2 className="w-5 h-5 text-cyan-400 mb-3" />
                  <h3 className="text-base font-semibold text-white mb-1.5">Verified Residential Routing</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Every advertised city undergoes lawful residential ISP verification before activation in our ordering catalog.
                  </p>
                </div>
                <div className="dc-glass rounded-xl p-5">
                  <Wallet className="w-5 h-5 text-violet-400 mb-3" />
                  <h3 className="text-base font-semibold text-white mb-1.5">Atomic Wallet Ledger</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    All deposits require verified approval and every purchase or renewal generates an immutable financial ledger entry.
                  </p>
                </div>
                <div className="dc-glass rounded-xl p-5">
                  <Shield className="w-5 h-5 text-blue-400 mb-3" />
                  <h3 className="text-base font-semibold text-white mb-1.5">Human-Verified Provisioning</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Administrators manually configure, test, and isolate each node before delivering encrypted credentials to your portal.
                  </p>
                </div>
                <div className="dc-glass rounded-xl p-5">
                  <Terminal className="w-5 h-5 text-violet-400 mb-3" />
                  <h3 className="text-base font-semibold text-white mb-1.5">Windows, Linux &amp; RDP Parity</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Run Windows Server 2022, Ubuntu 24.04 LTS, or low-latency Residential RDP across 1 to 30-day billing durations.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-20 border-b border-blue-900/50">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-medium text-cyan-300 mb-2">Deployment Lifecycle</p>
            <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight text-balance">
              How Provisioning Works
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Create Account',
                desc: 'Register securely with Email & Password or Google Sign-In to initialize your customer wallet.',
              },
              {
                num: '02',
                title: 'Add Wallet Funds',
                desc: 'Submit a deposit request using an admin-enabled payment method and wait for verified approval.',
              },
              {
                num: '03',
                title: 'Order VPS or RDP',
                desc: 'Select Windows VPS, Linux VPS, or Residential RDP with your verified US city and duration.',
              },
              {
                num: '04',
                title: 'Receive Credentials',
                desc: 'Engineers manually provision your server and publish your IP, port, username, and password in My VPS.',
              },
            ].map((step) => (
              <div key={step.num} className="dc-glass rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <span className="text-sm font-mono text-cyan-300">{step.num}.</span>
                  <h3 className="text-lg font-semibold text-white mt-2 mb-2">{step.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{step.desc}</p>
                </div>
                <div className="mt-5 pt-4 border-t border-blue-900/50 flex items-center gap-2 text-xs text-slate-400">
                  <Check className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Audited Workflow</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-20">
          <div className="text-center mb-10">
            <p className="text-sm font-medium text-cyan-300 mb-2">Operational Questions</p>
            <h2 className="text-3xl font-bold text-white tracking-tight">Frequently Asked Questions</h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className={`dc-glass rounded-xl overflow-hidden ${isOpen ? 'border-cyan-400/40' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-blue-950/30 transition-colors"
                  >
                    <span className="text-sm sm:text-base font-semibold text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-cyan-300 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-300 leading-relaxed border-t border-blue-900/50 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-blue-900/50 bg-[#02040A]/85 backdrop-blur-xl relative">
        <div className="dc-neon-line absolute inset-x-0 top-0 opacity-60" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <p className="text-base font-bold text-white font-display">{settings.brandName}</p>
            <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>{settings.supportEmail}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-400">
            <a href="#services" className="hover:text-cyan-300 transition-colors">
              Services
            </a>
            <a href="#locations" className="hover:text-cyan-300 transition-colors">
              Verified Locations
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-cyan-300 transition-colors"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-cyan-300 transition-colors"
            >
              Privacy Policy
            </button>
          </div>
        </div>
        <div className="border-t border-blue-900/40 py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} {settings.brandName}. All rights reserved.
        </div>
      </footer>

      {/* Terms / Privacy Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dc-glass-elevated dc-neon-border max-w-xl w-full rounded-2xl p-6 sm:p-7 relative overflow-hidden">
            <div className="dc-neon-line absolute inset-x-0 top-0" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-blue-900/60 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-cyan-400" />
                <h3 className="text-lg font-bold text-white">
                  {legalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="text-slate-400 hover:text-cyan-300 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {legalModal === 'terms' ? settings.termsSummary : settings.privacySummary}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 rounded-lg dc-btn-primary text-white text-sm font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
