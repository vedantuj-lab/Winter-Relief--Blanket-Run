import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  HeartHandshake,
  Layers,
  LogIn,
  MapPin,
  Menu,
  Network,
  PackageCheck,
  Scale,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  EditorialImage,
  MotionReveal,
  ROLE_ACCENTS,
  WinterReliefLogo,
} from '../components/ui/BrandVisuals';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';

interface PublicSnapshot {
  containsDemoData: boolean;
  verifiedOrganisations: number;
  collectionCentres: number;
  availableUnits: number;
  deliveredUnits: number;
  activeRequests: number;
  verifiedHandovers: number;
}

const CHALLENGE_CARDS = [
  {
    title: 'Pledged Items Are Not Ready Stock',
    body: 'Pledged donations cannot be promised to shelters until they physically arrive at a collection centre and pass inspection.',
  },
  {
    title: 'Quality & Sizing Screening',
    body: 'Damp wool, broken zippers, or torn garments are filtered out during check-in so shelters receive warm, usable clothing.',
  },
  {
    title: 'Urgent Shelter Prioritization',
    body: 'Verified shelters facing severe cold or long wait times are prioritized fairly instead of being overlooked.',
  },
  {
    title: 'Connected Network Delivery',
    body: 'Donors, collection hubs, partner NGOs, and volunteers share one verified delivery trail from pickup to handover.',
  },
];

const WORKFLOW_STAGES = [
  {
    step: '01 · Donate',
    title: 'Submit a Pledge',
    detail: 'Record item category, size, quantity, and drop-off or pickup preference.',
    icon: HeartHandshake,
    cardBg: 'bg-[#FAF0EA]',
    border: 'border-[#B95F35]/35',
    badgeBg: 'bg-[#B95F35] text-[#F1E9DA]',
    iconBg: 'bg-[#E7B49B]/55 text-[#B95F35]',
    accentText: 'text-[#B95F35]',
  },
  {
    step: '02 · Inspect',
    title: 'Physical Quality Check',
    detail: 'Collection centres confirm received counts and inspect warmth, dryness, and condition.',
    icon: ClipboardCheck,
    cardBg: 'bg-[#EEF7F1]',
    border: 'border-[#187B62]/35',
    badgeBg: 'bg-[#187B62] text-[#F1E9DA]',
    iconBg: 'bg-[#D6E9DA] text-[#173D32]',
    accentText: 'text-[#187B62]',
  },
  {
    step: '03 · Inventory',
    title: 'Verified Stock',
    detail: 'Approved items enter available inventory and move cleanly through reserved and dispatched states.',
    icon: Layers,
    cardBg: 'bg-[#EEF3F7]',
    border: 'border-[#263A59]/30',
    badgeBg: 'bg-[#263A59] text-[#F1E9DA]',
    iconBg: 'bg-[#D7E5EF] text-[#263A59]',
    accentText: 'text-[#263A59]',
  },
  {
    step: '04 · Allocate',
    title: 'Fair Matching',
    detail: 'Available stock is matched to verified shelters by urgency, wait time, and item fit.',
    icon: Scale,
    cardBg: 'bg-[#F4EFF9]',
    border: 'border-[#7856A6]/35',
    badgeBg: 'bg-[#7856A6] text-[#F1E9DA]',
    iconBg: 'bg-[#E9DFF1] text-[#654A61]',
    accentText: 'text-[#7856A6]',
  },
  {
    step: '05 · Deliver',
    title: 'Verified Handover',
    detail: 'Volunteers transport supplies and shelters confirm receipt with a one-time handover code.',
    icon: Truck,
    cardBg: 'bg-[#FBF0EF]',
    border: 'border-[#DE786A]/45',
    badgeBg: 'bg-[#DE786A] text-[#28312F]',
    iconBg: 'bg-[#F0D8D9] text-[#722F45]',
    accentText: 'text-[#722F45]',
  },
];

const PUBLIC_GET_INVOLVED = [
  {
    portalParam: 'DONOR',
    accentKey: 'DONOR' as const,
    title: 'Donor',
    desc: 'Donate winter essentials and track your contributions from pledge to delivery.',
    icon: HeartHandshake,
  },
  {
    portalParam: 'SHELTER',
    accentKey: 'SHELTER' as const,
    title: 'Shelter / NGO',
    desc: 'Submit winter requirements, track incoming support, and confirm handovers.',
    icon: ShieldCheck,
  },
  {
    portalParam: 'OPERATIONS',
    accentKey: 'COLLECTION_MANAGER' as const,
    title: 'Operations',
    desc: 'Receive donations, inspect items, manage inventory, and coordinate partner transfers.',
    icon: PackageCheck,
  },
  {
    portalParam: 'VOLUNTEER',
    accentKey: 'VOLUNTEER' as const,
    title: 'Volunteer',
    desc: 'Set your availability and accept pickup and delivery assignments across your area.',
    icon: Truck,
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<PublicSnapshot | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    apiRequest<PublicSnapshot>('/public/snapshot')
      .then(setSnapshot)
      .catch(() => setSnapshot(null));
  }, []);

  return (
    <div id="home" className="min-h-screen bg-[#F1E9DA] text-[#28312F] flex flex-col">
      {/* Sticky Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#173D32]/95 backdrop-blur-md border-b border-[#F1E9DA]/15 text-[#F1E9DA]">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <a href="#home" className="shrink-0">
            <WinterReliefLogo tone="dark" size="md" showSubtitle={true} primary="#187B62" />
          </a>

          <nav
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#F1E9DA]/85"
            aria-label="Primary navigation"
          >
            <a href="#home" className="hover:text-[#E9D8AF] transition-colors whitespace-nowrap">
              Home
            </a>
            <a href="#challenge" className="hover:text-[#E9D8AF] transition-colors whitespace-nowrap">
              The Challenge
            </a>
            <a href="#how-it-works" className="hover:text-[#E9D8AF] transition-colors whitespace-nowrap">
              How It Works
            </a>
            <a href="#partner-network" className="hover:text-[#E9D8AF] transition-colors whitespace-nowrap">
              Partner Network
            </a>
            <Link to="/map" className="hover:text-[#E9D8AF] transition-colors whitespace-nowrap">
              Operations Map
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <Link
                to={getDashboardPathForRole(user.role)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#E9D8AF] text-[#173D32] hover:bg-[#F1E9DA] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-[#F1E9DA]/30 text-[#F1E9DA] hover:bg-[#F1E9DA]/12 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#C87858] text-[#FAF5EE] hover:bg-[#B95F35] transition-colors whitespace-nowrap shrink-0 shadow-sm"
                >
                  <span>Get Involved</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-lg border border-[#F1E9DA]/25 text-[#F1E9DA] hover:bg-[#F1E9DA]/10"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Navigation */}
        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="lg:hidden overflow-hidden border-t border-[#F1E9DA]/15 bg-[#173D32]"
            >
              <div className="px-5 py-4 flex flex-col gap-3 text-sm font-medium">
                <a
                  href="#home"
                  onClick={() => setMobileNavOpen(false)}
                  className="py-1 text-[#F1E9DA]/90 hover:text-[#E9D8AF]"
                >
                  Home
                </a>
                <a
                  href="#challenge"
                  onClick={() => setMobileNavOpen(false)}
                  className="py-1 text-[#F1E9DA]/90 hover:text-[#E9D8AF]"
                >
                  The Challenge
                </a>
                <a
                  href="#how-it-works"
                  onClick={() => setMobileNavOpen(false)}
                  className="py-1 text-[#F1E9DA]/90 hover:text-[#E9D8AF]"
                >
                  How It Works
                </a>
                <a
                  href="#partner-network"
                  onClick={() => setMobileNavOpen(false)}
                  className="py-1 text-[#F1E9DA]/90 hover:text-[#E9D8AF]"
                >
                  Partner Network
                </a>
                <Link
                  to="/map"
                  onClick={() => setMobileNavOpen(false)}
                  className="py-1 text-[#F1E9DA]/90 hover:text-[#E9D8AF]"
                >
                  Operations Map
                </Link>
                {!user && (
                  <div className="pt-2 border-t border-[#F1E9DA]/15 flex items-center gap-3">
                    <Link
                      to="/login"
                      onClick={() => setMobileNavOpen(false)}
                      className="flex-1 text-center py-2 rounded-lg border border-[#F1E9DA]/30 text-[#F1E9DA]"
                    >
                      Sign In
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setMobileNavOpen(false)}
                      className="flex-1 text-center py-2 rounded-lg bg-[#C87858] text-[#FAF5EE] font-semibold"
                    >
                      Get Involved
                    </Link>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#173D32] via-[#187B62] to-[#173D32] text-[#F1E9DA]">
          <div
            className="pointer-events-none absolute -top-24 right-[-6%] w-[480px] h-[480px] rounded-full opacity-25 blur-3xl"
            style={{ background: 'radial-gradient(circle, #E7B49B 0%, #B99145 45%, transparent 70%)' }}
          />
          <div
            className="pointer-events-none absolute -bottom-24 left-[-8%] w-[420px] h-[420px] rounded-full opacity-20 blur-3xl"
            style={{ background: 'radial-gradient(circle, #D6E9DA 0%, transparent 70%)' }}
          />

          <div className="relative max-w-7xl mx-auto px-5 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-18">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between py-2">
                <div>
                  <p className="text-xs font-semibold tracking-wider uppercase text-[#E9D8AF] mb-4">
                    Blanket Run · Coordinated Winter Relief
                  </p>
                  <h1 className="font-serif-display text-4xl sm:text-5xl lg:text-[3.45rem] leading-[1.07] text-[#F1E9DA] mb-6 [text-wrap:balance]">
                    Making Every Winter Donation Reach the Right Hands.
                  </h1>
                  <p className="text-base sm:text-lg text-[#D6E9DA] leading-relaxed max-w-xl mb-8">
                    Winter Relief connects donors, verified shelters, collection centres, and
                    volunteers in one coordinated network—ensuring every coat and blanket is checked
                    for quality, allocated fairly, and delivered where warmth is needed most.
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5">
                    <Link
                      to={user ? getDashboardPathForRole(user.role) : '/register'}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold rounded-lg bg-[#E7B49B] text-[#173D32] hover:bg-[#F1E9DA] transition-colors whitespace-nowrap shadow-md"
                    >
                      <span>{user ? 'Open Dashboard' : 'Get Involved'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    {!user && (
                      <Link
                        to="/login"
                        className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg border border-[#F1E9DA]/35 bg-[#173D32]/50 text-[#F1E9DA] hover:bg-[#173D32]/80 transition-colors whitespace-nowrap"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>Sign In</span>
                      </Link>
                    )}
                  </div>
                </div>

                <div className="mt-10 pt-6 border-t border-[#F1E9DA]/20">
                  <p className="text-xs text-[#E9D8AF]/90 font-medium">
                    Every Donation Counts. Every Winter Need Matters.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-6 relative">
                <div className="h-full min-h-[360px] rounded-2xl overflow-hidden border border-[#F1E9DA]/20 bg-[#28312F] relative shadow-2xl">
                  <EditorialImage
                    src="/src/assets/images/hero_relief_centre_1797516436523.jpg"
                    alt="Volunteers sorting labeled crates of winter coats and wool blankets inside a sunlit collection centre warehouse"
                    className="w-full h-full object-cover min-h-[360px]"
                    fallbackTitle="Collection Centre Supply Hub"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#173D32]/90 via-[#173D32]/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-5 left-5 right-5 bg-[#F1E9DA]/95 backdrop-blur-md border border-[#B99145]/45 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-lg">
                    <div>
                      <p className="text-sm font-bold text-[#173D32]">
                        Verified Collection Hubs &amp; Shelters
                      </p>
                      <p className="text-xs text-[#3E4544] mt-0.5">
                        View active relief locations and open requirements across the network.
                      </p>
                    </div>
                    <Link
                      to="/map"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#263A59] text-[#F1E9DA] text-xs font-semibold hover:bg-[#173D32] transition-colors whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Operations Map</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Network Summary */}
            <div className="mt-10 bg-[#FAF7F2]/95 text-[#28312F] border border-[#E9D8AF]/50 rounded-xl p-5 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#28312F]/10">
                <span className="text-xs font-bold uppercase tracking-wider text-[#173D32]">
                  Live Relief Activity
                </span>
                {snapshot?.containsDemoData && (
                  <span className="text-xs text-[#60483A] font-medium">Sample relief data active</span>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-5">
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Verified Partners</p>
                  <p className="font-mono-data text-2xl font-bold text-[#173D32]">
                    {snapshot ? snapshot.verifiedOrganisations : '0'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Collection Centres</p>
                  <p className="font-mono-data text-2xl font-bold text-[#263A59]">
                    {snapshot ? snapshot.collectionCentres : '0'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Available Stock</p>
                  <p className="font-mono-data text-2xl font-bold text-[#187B62]">
                    {snapshot ? snapshot.availableUnits : '0'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Active Shelter Needs</p>
                  <p className="font-mono-data text-2xl font-bold text-[#B95F35]">
                    {snapshot ? snapshot.activeRequests : '0'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Delivered Items</p>
                  <p className="font-mono-data text-2xl font-bold text-[#654A61]">
                    {snapshot ? snapshot.deliveredUnits : '0'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#3E4544] mb-1">Confirmed Handovers</p>
                  <p className="font-mono-data text-2xl font-bold text-[#722F45]">
                    {snapshot ? snapshot.verifiedHandovers : '0'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 1. THE CHALLENGE */}
        <section
          id="challenge"
          className="bg-gradient-to-b from-[#54283B] via-[#722F45] to-[#54283B] text-[#F1E9DA] py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-6">
            <MotionReveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-12">
                <div className="lg:col-span-7">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#DCC7A7] mb-2">
                    The Challenge
                  </p>
                  <h2 className="font-serif-display text-3xl sm:text-4xl leading-tight text-[#F1E9DA] [text-wrap:balance]">
                    Why winter donations often fall short of the shelters that need them most.
                  </h2>
                </div>
                <p className="lg:col-span-5 text-sm sm:text-base text-[#F0D8D9]/90 leading-relaxed">
                  Informal drives struggle with unverified pledges, unscreened garments, isolated
                  surpluses, and unconfirmed last-mile deliveries.
                </p>
              </div>
            </MotionReveal>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {CHALLENGE_CARDS.map((card, idx) => (
                <MotionReveal key={card.title} delay={idx * 0.05}>
                  <div
                    className={`h-full rounded-xl p-6 border transition-transform duration-200 hover:-translate-y-0.5 ${
                      idx === 0
                        ? 'bg-[#DCC7A7] text-[#28312F] border-[#E7B49B]'
                        : 'bg-[#F0D8D9]/12 text-[#F1E9DA] border-[#C88E9B]/35'
                    }`}
                  >
                    <h3 className="text-base font-bold mb-2.5">{card.title}</h3>
                    <p
                      className={`text-sm leading-relaxed ${
                        idx === 0 ? 'text-[#28312F]/85' : 'text-[#F0D8D9]/85'
                      }`}
                    >
                      {card.body}
                    </p>
                  </div>
                </MotionReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 2. HOW IT WORKS */}
        <section id="how-it-works" className="bg-[#E9ECE5] py-16 lg:py-20 border-b border-[#28312F]/10">
          <div className="max-w-7xl mx-auto px-5 sm:px-6">
            <MotionReveal>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div className="max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#187B62] mb-2">
                    How It Works
                  </p>
                  <h2 className="font-serif-display text-3xl sm:text-4xl text-[#173D32] [text-wrap:balance]">
                    Five clear accountability stages from pledge to shelter handover.
                  </h2>
                </div>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#173D32] text-[#F1E9DA] text-xs sm:text-sm font-semibold hover:bg-[#187B62] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </MotionReveal>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
              {WORKFLOW_STAGES.map((stage, idx) => {
                const Icon = stage.icon;
                return (
                  <MotionReveal key={stage.step} delay={idx * 0.05}>
                    <div
                      className={`h-full rounded-xl p-5 border ${stage.cardBg} ${stage.border} flex flex-col justify-between shadow-sm`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-4">
                          <span className={`font-mono-data text-[11px] font-bold px-2.5 py-1 rounded ${stage.badgeBg}`}>
                            {stage.step}
                          </span>
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stage.iconBg}`}>
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </div>
                        </div>
                        <h3 className={`text-base font-bold mb-2 ${stage.accentText}`}>
                          {stage.title}
                        </h3>
                        <p className="text-sm text-[#3E4544] leading-relaxed">{stage.detail}</p>
                      </div>
                    </div>
                  </MotionReveal>
                );
              })}
            </div>

            <MotionReveal>
              <div className="bg-[#FAF7F2] border border-[#28312F]/12 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5">
                  <h3 className="text-lg font-bold text-[#173D32] mb-2">
                    Physical Inspection Before Allocation
                  </h3>
                  <p className="text-sm text-[#3E4544] leading-relaxed">
                    Donations stay separate from shelter inventory until a collection centre records
                    physical arrival and confirms warmth, cleanliness, and sizing.
                  </p>
                </div>
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-4 rounded-lg bg-[#E7B49B]/35 border border-[#B95F35]/35">
                    <span className="font-bold text-[#B95F35] block mb-1">1. Pledged</span>
                    <p className="font-semibold text-[#28312F]">20 Blankets Scheduled</p>
                    <p className="text-[#3E4544] mt-1">Awaiting drop-off or volunteer pickup.</p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#E9D8AF]/60 border border-[#C49A38]/50">
                    <span className="font-bold text-[#60483A] block mb-1">2. Inspected</span>
                    <p className="font-semibold text-[#28312F]">18 Received · 2 Excluded</p>
                    <p className="text-[#3E4544] mt-1">Damaged items separated at check-in.</p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#D6E9DA] border border-[#187B62]/45">
                    <span className="font-bold text-[#173D32] block mb-1">3. Ready Inventory</span>
                    <p className="font-semibold text-[#173D32]">16 Verified Units</p>
                    <p className="text-[#173D32]/80 mt-1">Available for shelter allocation.</p>
                  </div>
                </div>
              </div>
            </MotionReveal>
          </div>
        </section>

        {/* 3. PARTNER NETWORK */}
        <section
          id="partner-network"
          className="bg-gradient-to-br from-[#654A61] via-[#54283B] to-[#463358] text-[#F1E9DA] py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#E9D8AF] mb-2">
                    Partner Network
                  </p>
                  <h2 className="font-serif-display text-3xl sm:text-4xl leading-tight text-[#F1E9DA] [text-wrap:balance]">
                    Coordinating surplus supplies across shelters and partner NGOs.
                  </h2>
                </div>

                <div className="bg-[#28312F]/45 border border-[#C9B8E5]/30 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#E9DFF1]">
                    <Network className="w-4 h-4 text-[#B99145]" />
                    <span>Inter-Organisation Transfer Coordination</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center text-xs">
                    <div className="sm:col-span-5 p-3.5 rounded-xl bg-[#E9DFF1] text-[#28312F]">
                      <p className="font-bold text-[#654A61]">Partner Hub North</p>
                      <p className="font-mono-data text-base font-bold text-[#187B62] mt-1">
                        60 available blankets
                      </p>
                      <p className="text-[#3E4544] mt-0.5">Shared with verified partners</p>
                    </div>

                    <div className="sm:col-span-1 flex items-center justify-center text-[#E9D8AF] font-mono-data font-bold">
                      →
                    </div>

                    <div className="sm:col-span-5 p-3.5 rounded-xl bg-[#D6E9DA] text-[#173D32]">
                      <p className="font-bold">East Night Shelter</p>
                      <p className="font-mono-data text-base font-bold text-[#B95F35] mt-1">
                        40 blankets needed
                      </p>
                      <p className="text-[#173D32]/80 mt-0.5">Verified shelter request</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#E9DFF1]/90">
                  <div className="p-4 rounded-xl bg-[#F1E9DA]/8 border border-[#C9B8E5]/20">
                    <p className="font-bold text-[#E9D8AF] mb-1">Sharing Controls</p>
                    <p>
                      Organisations control whether available stock is shared with approved
                      partners or kept internal.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F1E9DA]/8 border border-[#C9B8E5]/20">
                    <p className="font-bold text-[#E9D8AF] mb-1">Protected Transit</p>
                    <p>
                      Dispatched stock stays protected while unused reservations can be reassigned
                      when shelter needs change.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="rounded-xl overflow-hidden border border-[#C9B8E5]/25 bg-[#28312F] shadow-xl">
                  <EditorialImage
                    src="/src/assets/images/sorting_jackets_rack_1797516435538.jpg"
                    alt="Winter parkas and knit sweaters sorted by size on garment racks inside a collection centre"
                    className="w-full h-56 object-cover"
                    fallbackTitle="Sorted Winter Garment Rack"
                  />
                  <div className="p-4">
                    <p className="text-sm font-medium text-[#F1E9DA]">
                      Size-sorted jackets, sweaters, and thermal blankets checked before dispatch.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl overflow-hidden border border-[#C9B8E5]/25 bg-[#28312F] shadow-xl">
                  <EditorialImage
                    src="/src/assets/images/volunteer_dispatch_crates_1797516439185.jpg"
                    alt="Sealed relief cartons and bundled thermal blankets prepared on wooden pallets for delivery"
                    className="w-full h-56 object-cover"
                    fallbackTitle="Dispatch Loading Bay"
                  />
                  <div className="p-4">
                    <p className="text-sm font-medium text-[#F1E9DA]">
                      Partner transfers confirmed at receipt with complete quantity accountability.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. FAIR ALLOCATION */}
        <section id="fair-allocation" className="bg-[#D6E9DA]/55 py-16 lg:py-20 border-b border-[#187B62]/20">
          <div className="max-w-7xl mx-auto px-5 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#263A59]">
                  Fair Allocation
                </p>
                <h2 className="font-serif-display text-3xl sm:text-4xl text-[#173D32] [text-wrap:balance]">
                  Transparent priority based on real shelter need.
                </h2>
                <p className="text-sm sm:text-base text-[#28312F]/85 leading-relaxed">
                  Verified shelters are prioritized clearly by urgency, wait duration, unmet
                  quantities, and item or size match against checked inventory.
                </p>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Verified Shelters', desc: 'Only verified organisations enter live allocation queues.' },
                    { label: 'Urgency & Wait Time', desc: 'Urgent winter requests and longer waits rank highest.' },
                    { label: 'Category & Size Fit', desc: 'Matches exact winter clothing and blanket sizing.' },
                    { label: 'Protected Stock Locks', desc: 'Prevents double-booking the same inventory batch.' },
                  ].map((rule) => (
                    <div
                      key={rule.label}
                      className="p-4 rounded-lg bg-[#FAF7F2] border border-[#187B62]/25"
                    >
                      <p className="font-bold text-[#263A59]">{rule.label}</p>
                      <p className="text-[#3E4544] mt-1">{rule.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-2xl bg-[#263A59] text-[#F1E9DA] p-6 shadow-xl border border-[#536D91]/40 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1E9DA]/15">
                    <div>
                      <span className="text-[11px] font-semibold uppercase text-[#E9D8AF]">
                        Priority Allocation Match
                      </span>
                      <h3 className="text-lg font-bold text-[#F1E9DA]">
                        Reserve 40 Thermal Blankets
                      </h3>
                    </div>
                    <span className="px-2.5 py-1 rounded bg-[#722F45] text-[#F0D8D9] text-xs font-bold">
                      Urgent
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#F1E9DA]/10">
                      <span className="text-[#D7E5EF] block">Wait Time</span>
                      <span className="font-mono-data text-base font-bold text-[#F1E9DA]">19.4 hrs</span>
                    </div>
                    <div className="p-3 rounded-lg bg-[#F1E9DA]/10">
                      <span className="text-[#D7E5EF] block">Remaining Need</span>
                      <span className="font-mono-data text-base font-bold text-[#E7B49B]">40 units</span>
                    </div>
                    <div className="p-3 rounded-lg bg-[#F1E9DA]/10">
                      <span className="text-[#D7E5EF] block">Condition</span>
                      <span className="font-mono-data text-base font-bold text-[#D6E9DA]">Ready</span>
                    </div>
                    <div className="p-3 rounded-lg bg-[#F1E9DA]/10">
                      <span className="text-[#D7E5EF] block">Size</span>
                      <span className="font-mono-data text-base font-bold text-[#E9D8AF]">Universal</span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#173D32]/65 border border-[#187B62]/50 text-xs text-[#D6E9DA] leading-relaxed">
                    Prioritized because the shelter is verified, marked urgent for cold exposure, has
                    waited longest in the queue, and matches available blankets nearby.
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-[#D6E9DA]">
                    <CheckCircle2 className="w-4 h-4 text-[#E9D8AF]" />
                    <span>Reviewed and confirmed by authorised coordinators</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. OPERATIONS MAP HIGHLIGHT */}
        <section
          id="operations-map"
          className="bg-gradient-to-r from-[#263A59] via-[#263A59] to-[#317C7B] text-[#F1E9DA] py-14"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#E9D8AF]">
                Operations Map
              </p>
              <h2 className="font-serif-display text-3xl text-[#F1E9DA]">
                Explore shelters, collection centres, and active needs in real time.
              </h2>
              <p className="text-sm text-[#D7E5EF] leading-relaxed">
                Filter hubs by type or organisation, inspect available inventory and unmet shelter
                requests, while private donor home addresses stay hidden.
              </p>
            </div>
            <Link
              to="/map"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#E9D8AF] text-[#263A59] text-sm font-bold hover:bg-[#F1E9DA] transition-colors whitespace-nowrap shadow-md"
            >
              <MapPin className="w-4 h-4" />
              <span>Open Operations Map</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        {/* 6. GET INVOLVED */}
        <section id="get-involved" className="max-w-7xl mx-auto px-5 sm:px-6 py-16 lg:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-[#654A61] mb-2">
              Get Involved
            </p>
            <h2 className="font-serif-display text-3xl sm:text-4xl text-[#173D32] [text-wrap:balance]">
              Join Winter Relief in the role that fits how you help.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-14">
            {PUBLIC_GET_INVOLVED.map((item) => {
              const Icon = item.icon;
              const accent = ROLE_ACCENTS[item.accentKey];
              return (
                <div
                  key={item.portalParam}
                  className={`${accent.cardSurface} border ${accent.cardBorder} rounded-xl p-6 flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow`}
                >
                  <div>
                    <div
                      className={`w-10 h-10 rounded-lg ${accent.badgeSolid} flex items-center justify-center mb-4`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className={`text-lg font-bold mb-2 ${accent.accentText}`}>{item.title}</h3>
                    <p className="text-sm text-[#3E4544] leading-relaxed mb-5">{item.desc}</p>
                  </div>
                  <Link
                    to={`/login?role=${item.portalParam}`}
                    className={`inline-flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-semibold ${accent.softTint} ${accent.accentText} hover:opacity-90 transition-opacity`}
                  >
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl overflow-hidden bg-gradient-to-r from-[#263A59] via-[#173D32] to-[#54283B] text-[#F1E9DA] p-8 sm:p-10 shadow-xl border border-[#B99145]/30">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#E9D8AF]">
                  Winter Relief · Blanket Run
                </p>
                <h2 className="font-serif-display text-2xl sm:text-3xl leading-tight">
                  Every Donation Counts. Every Winter Need Matters.
                </h2>
                <p className="text-sm text-[#D6E9DA] leading-relaxed">
                  Created by <strong className="text-[#F1E9DA]">Team Tech Dynamites</strong> —{' '}
                  <strong className="text-[#E9D8AF]">Vedant Dalvi</strong> (Team Leader) and{' '}
                  <strong className="text-[#E9D8AF]">Prince Gupta</strong> (Team Member).
                </p>
              </div>
              <div className="lg:col-span-5 flex flex-wrap lg:justify-end items-center gap-3">
                <Link
                  to="/register"
                  className="px-5 py-3 text-sm font-bold rounded-lg bg-[#E7B49B] text-[#173D32] hover:bg-[#F1E9DA] transition-colors whitespace-nowrap"
                >
                  Get Involved
                </Link>
                <Link
                  to="/login"
                  className="px-5 py-3 text-sm font-semibold rounded-lg border border-[#F1E9DA]/35 text-[#F1E9DA] hover:bg-[#F1E9DA]/12 transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#28312F] text-[#D9D0C2] border-t border-[#F1E9DA]/10">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <WinterReliefLogo tone="dark" size="compact" showSubtitle={false} primary="#187B62" />
            <div className="text-[#AEB5B3] flex items-center flex-wrap gap-2">
              <span aria-hidden="true">·</span>
              <span>Blanket Run</span>
              <span aria-hidden="true">·</span>
              <span>Team Tech Dynamites (Vedant Dalvi &amp; Prince Gupta)</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#home" className="hover:text-[#E9D8AF]">Home</a>
            <a href="#challenge" className="hover:text-[#E9D8AF]">The Challenge</a>
            <a href="#how-it-works" className="hover:text-[#E9D8AF]">How It Works</a>
            <a href="#partner-network" className="hover:text-[#E9D8AF]">Partner Network</a>
            <Link to="/map" className="hover:text-[#E9D8AF]">Operations Map</Link>
            <Link to="/login" className="hover:text-[#E9D8AF]">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
