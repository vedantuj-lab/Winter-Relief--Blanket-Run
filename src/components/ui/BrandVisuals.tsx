import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Package,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import type { UserRole } from '../../types/domain';

export function WinterReliefMark({
  className = 'w-9 h-9',
  variant = 'badge',
  primary = '#173D32',
  accent = '#E9D8AF',
}: {
  className?: string;
  variant?: 'badge' | 'dark' | 'light';
  primary?: string;
  accent?: string;
  inner?: string;
}) {
  const showContainer = variant === 'badge';
  const handColor = variant === 'light' ? '#173D32' : '#F1E9DA';
  const topBlanket = variant === 'light' ? '#C87858' : '#E7B49B';
  const bottomBlanket = variant === 'light' ? '#B95F35' : '#C87858';
  const warmthColor = variant === 'light' ? '#C49A38' : accent;

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0`}
      aria-hidden="true"
    >
      {showContainer && (
        <>
          <rect x="2" y="2" width="44" height="44" rx="11" fill={primary} />
          <rect
            x="3"
            y="3"
            width="42"
            height="42"
            rx="10"
            stroke={warmthColor}
            strokeOpacity="0.3"
            strokeWidth="1"
          />
        </>
      )}
      <path
        d="M18.4 18.4C19.3 15.4 21.4 13.8 24 13.8C26.6 13.8 28.7 15.4 29.6 18.4H18.4Z"
        fill={warmthColor}
      />
      <path
        d="M24 8.6V11.2M16.8 11.5L18.5 13.2M31.2 11.5L29.5 13.2"
        stroke={warmthColor}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="15.5" y="21.4" width="16.2" height="4.8" rx="2.4" fill={topBlanket} />
      <rect x="15.5" y="28.0" width="16.2" height="4.8" rx="2.4" fill={bottomBlanket} />
      <path
        d="M30.8 23.2C32.4 23.9 33.4 25.4 33.4 27.1C33.4 28.8 32.4 29.8 31.2 30.2"
        stroke={topBlanket}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M7.8 22.8C7.8 20.3 9.7 19.3 11.0 20.8L12.1 22.2"
        stroke={handColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.8 23.0C7.8 31.5 12.9 37.5 21.4 39.4"
        stroke={handColor}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M40.2 22.8C40.2 20.3 38.3 19.3 37.0 20.8L35.9 22.2"
        stroke={handColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M40.2 23.0C40.2 31.5 35.1 37.5 26.6 39.4"
        stroke={handColor}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WinterReliefLogo({
  tone = 'dark',
  size = 'md',
  showSubtitle = true,
  primary = '#187B62',
}: {
  tone?: 'dark' | 'light';
  size?: 'compact' | 'md' | 'lg';
  showSubtitle?: boolean;
  primary?: string;
}) {
  const markSize = size === 'compact' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const titleSize =
    size === 'compact'
      ? 'text-lg sm:text-xl'
      : size === 'lg'
      ? 'text-2xl sm:text-3xl'
      : 'text-xl sm:text-2xl';
  const titleColor = tone === 'dark' ? 'text-[#F1E9DA]' : 'text-[#173D32]';
  const subColor = tone === 'dark' ? 'text-[#E9D8AF]/90' : 'text-[#60483A]';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <WinterReliefMark className={markSize} variant="badge" primary={primary} />
      <span className="flex flex-col leading-none">
        <span className={`font-serif-display tracking-tight ${titleSize} ${titleColor}`}>
          Winter Relief
        </span>
        {showSubtitle && (
          <span className={`text-[10px] font-bold tracking-[0.14em] uppercase mt-1 ${subColor}`}>
            Blanket Run
          </span>
        )}
      </span>
    </span>
  );
}

export function FullScreenBrandLoader({ message = 'Loading Winter Relief...' }: { message?: string }) {
  return (
    <div className="min-h-screen bg-[#F1E9DA] flex flex-col items-center justify-center p-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <WinterReliefMark className="w-14 h-14 shadow-md rounded-2xl animate-pulse" />
        <div>
          <p className="font-serif-display text-2xl text-[#173D32]">Winter Relief</p>
          <p className="text-xs font-medium text-[#3E4544] mt-1">{message}</p>
        </div>
      </div>
    </div>
  );
}

export function MotionReveal({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function EditorialImage({
  src,
  alt,
  className = '',
  fallbackTitle = 'Winter Relief Logistics',
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#173D32] via-[#263A59] to-[#28312F] text-[#F1E9DA] p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Package className="w-8 h-8 text-[#B99145] mb-2" />
        <span className="text-sm font-medium text-center">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const STATUS_STYLE_MAP: Record<
  string,
  { border: string; bg: string; text: string; icon: React.ComponentType<{ className?: string }>; label: string }
> = {
  VERIFIED: {
    border: 'border-[#187B62]/35',
    bg: 'bg-[#D6E9DA]',
    text: 'text-[#173D32]',
    icon: ShieldCheck,
    label: 'Verified',
  },
  READY: {
    border: 'border-[#187B62]/40',
    bg: 'bg-[#D6E9DA]',
    text: 'text-[#173D32]',
    icon: CheckCircle2,
    label: 'Ready',
  },
  ACCEPTED: {
    border: 'border-[#187B62]/40',
    bg: 'bg-[#D6E9DA]',
    text: 'text-[#173D32]',
    icon: CheckCircle2,
    label: 'Accepted',
  },
  AVAILABLE: {
    border: 'border-[#317C7B]/40',
    bg: 'bg-[#E7F0F4]',
    text: 'text-[#263A59]',
    icon: Package,
    label: 'Available',
  },
  DELIVERED: {
    border: 'border-[#187B62]/40',
    bg: 'bg-[#187B62]/15',
    text: 'text-[#173D32]',
    icon: CheckCircle2,
    label: 'Delivered',
  },
  COMPLETED: {
    border: 'border-[#187B62]/40',
    bg: 'bg-[#187B62]/15',
    text: 'text-[#173D32]',
    icon: CheckCircle2,
    label: 'Completed',
  },
  FULFILLED: {
    border: 'border-[#187B62]/40',
    bg: 'bg-[#D6E9DA]',
    text: 'text-[#173D32]',
    icon: CheckCircle2,
    label: 'Fulfilled',
  },
  APPROVED: {
    border: 'border-[#317C7B]/40',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: CheckCircle2,
    label: 'Approved',
  },
  OPEN: {
    border: 'border-[#C49A38]/55',
    bg: 'bg-[#E9D8AF]/75',
    text: 'text-[#60483A]',
    icon: Clock,
    label: 'Pending',
  },
  PENDING: {
    border: 'border-[#C49A38]/55',
    bg: 'bg-[#E9D8AF]/75',
    text: 'text-[#60483A]',
    icon: Clock,
    label: 'Pending',
  },
  PLEDGED: {
    border: 'border-[#B95F35]/45',
    bg: 'bg-[#E7B49B]/55',
    text: 'text-[#60483A]',
    icon: Clock,
    label: 'Pledged',
  },
  SCHEDULED: {
    border: 'border-[#C49A38]/60',
    bg: 'bg-[#E9D8AF]/80',
    text: 'text-[#60483A]',
    icon: Truck,
    label: 'Pickup Scheduled',
  },
  REQUESTED: {
    border: 'border-[#7856A6]/35',
    bg: 'bg-[#E9DFF1]',
    text: 'text-[#654A61]',
    icon: Clock,
    label: 'Requested',
  },
  UNDER_INSPECTION: {
    border: 'border-[#C49A38]/60',
    bg: 'bg-[#E9D8AF]',
    text: 'text-[#60483A]',
    icon: Clock,
    label: 'Under Inspection',
  },
  CONDITIONAL: {
    border: 'border-[#B95F35]/55',
    bg: 'bg-[#E7B49B]/60',
    text: 'text-[#60483A]',
    icon: AlertTriangle,
    label: 'Requires Review',
  },
  RECEIVED: {
    border: 'border-[#536D91]/40',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: Package,
    label: 'Received',
  },
  RESERVED: {
    border: 'border-[#7856A6]/45',
    bg: 'bg-[#E9DFF1]',
    text: 'text-[#654A61]',
    icon: Package,
    label: 'Reserved',
  },
  ALLOCATED: {
    border: 'border-[#7856A6]/45',
    bg: 'bg-[#E9DFF1]',
    text: 'text-[#654A61]',
    icon: Package,
    label: 'Allocated',
  },
  PICKUP_SCHEDULED: {
    border: 'border-[#7856A6]/45',
    bg: 'bg-[#E9DFF1]',
    text: 'text-[#654A61]',
    icon: Truck,
    label: 'Pickup Scheduled',
  },
  DISPATCHED: {
    border: 'border-[#317C7B]/45',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: Truck,
    label: 'Dispatched',
  },
  IN_TRANSIT: {
    border: 'border-[#317C7B]/45',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: Truck,
    label: 'In Transit',
  },
  PARTIALLY_ALLOCATED: {
    border: 'border-[#317C7B]/50',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: Package,
    label: 'Partially Fulfilled',
  },
  PARTIALLY_ACCEPTED: {
    border: 'border-[#317C7B]/50',
    bg: 'bg-[#D7E5EF]',
    text: 'text-[#263A59]',
    icon: Package,
    label: 'Partially Accepted',
  },
  CRITICAL: {
    border: 'border-[#722F45]/60',
    bg: 'bg-[#F0D8D9]',
    text: 'text-[#54283B]',
    icon: AlertTriangle,
    label: 'Critical',
  },
  URGENT: {
    border: 'border-[#722F45]/50',
    bg: 'bg-[#F0D8D9]',
    text: 'text-[#54283B]',
    icon: AlertTriangle,
    label: 'Urgent',
  },
  HIGH: {
    border: 'border-[#B95F35]/55',
    bg: 'bg-[#E7B49B]/70',
    text: 'text-[#60483A]',
    icon: AlertTriangle,
    label: 'High',
  },
  MEDIUM: {
    border: 'border-[#C49A38]/55',
    bg: 'bg-[#E9D8AF]/80',
    text: 'text-[#60483A]',
    icon: Clock,
    label: 'Medium',
  },
  NORMAL: {
    border: 'border-[#829B82]/50',
    bg: 'bg-[#E9ECE5]',
    text: 'text-[#28312F]',
    icon: Clock,
    label: 'Normal',
  },
  CANCELLED: {
    border: 'border-[#3E4544]/35',
    bg: 'bg-[#E9ECE5]',
    text: 'text-[#3E4544]',
    icon: XCircle,
    label: 'Cancelled',
  },
  REJECTED: {
    border: 'border-[#722F45]/50',
    bg: 'bg-[#F0D8D9]',
    text: 'text-[#54283B]',
    icon: XCircle,
    label: 'Rejected',
  },
  RECONCILIATION_REQUIRED: {
    border: 'border-[#722F45]/50',
    bg: 'bg-[#F0D8D9]',
    text: 'text-[#54283B]',
    icon: AlertTriangle,
    label: 'Requires Review',
  },
  DISCREPANCY: {
    border: 'border-[#722F45]/50',
    bg: 'bg-[#F0D8D9]',
    text: 'text-[#54283B]',
    icon: AlertTriangle,
    label: 'Discrepancy',
  },
  LOW_STOCK: {
    border: 'border-[#C49A38]/60',
    bg: 'bg-[#E9D8AF]',
    text: 'text-[#60483A]',
    icon: AlertTriangle,
    label: 'Low Stock',
  },
};

export function StatusTag({ status, customLabel }: { status: string; customLabel?: string }) {
  const cfg = STATUS_STYLE_MAP[status] || {
    border: 'border-[#28312F]/20',
    bg: 'bg-[#E9ECE5]',
    text: 'text-[#28312F]',
    icon: Clock,
    label: status.replace(/_/g, ' '),
  };
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded border whitespace-nowrap ${cfg.border} ${cfg.bg} ${cfg.text}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{customLabel || cfg.label}</span>
    </span>
  );
}

export interface RoleAccentTheme {
  label: string;
  shortDesc: string;
  headerGrad: string;
  cardSurface: string;
  cardBorder: string;
  pageBg: string;
  topBarBg: string;
  accentBg: string;
  accentHover: string;
  accentText: string;
  softTint: string;
  borderAccent: string;
  kpiValueText: string;
  badgeSolid: string;
}

export const ROLE_ACCENTS: Record<UserRole, RoleAccentTheme> = {
  DONOR: {
    label: 'Donor',
    shortDesc: 'Donate winter essentials and track your contributions.',
    headerGrad: 'from-[#60483A] via-[#80604C] to-[#B95F35]',
    cardSurface: 'bg-[#FCF9F4]',
    cardBorder: 'border-[#C87858]/40 ring-1 ring-[#C87858]/10',
    pageBg: 'bg-[#F5EDE1]',
    topBarBg: 'bg-[#FAF4EC]/95',
    accentBg: 'bg-[#C87858]',
    accentHover: 'hover:bg-[#B95F35]',
    accentText: 'text-[#B95F35]',
    softTint: 'bg-[#E7B49B]/30',
    borderAccent: 'border-[#C87858]/55',
    kpiValueText: 'text-[#B95F35]',
    badgeSolid: 'bg-[#C87858] text-[#FAF5EE]',
  },
  SHELTER: {
    label: 'Shelter / NGO',
    shortDesc: 'Submit winter requirements and track incoming support.',
    headerGrad: 'from-[#173D32] via-[#215445] to-[#526F58]',
    cardSurface: 'bg-[#F9FCF9]',
    cardBorder: 'border-[#187B62]/35 ring-1 ring-[#187B62]/10',
    pageBg: 'bg-[#ECF2EC]',
    topBarBg: 'bg-[#F5F9F5]/95',
    accentBg: 'bg-[#173D32]',
    accentHover: 'hover:bg-[#187B62]',
    accentText: 'text-[#173D32]',
    softTint: 'bg-[#D6E9DA]/65',
    borderAccent: 'border-[#187B62]/50',
    kpiValueText: 'text-[#173D32]',
    badgeSolid: 'bg-[#187B62] text-[#F1E9DA]',
  },
  COLLECTION_MANAGER: {
    label: 'Operations · Collection Centre',
    shortDesc: 'Receive donations, inspect items and manage inventory.',
    headerGrad: 'from-[#28312F] via-[#3E4544] to-[#526F58]',
    cardSurface: 'bg-[#FAF9F5]',
    cardBorder: 'border-[#92905D]/45 ring-1 ring-[#C49A38]/15',
    pageBg: 'bg-[#EDECE3]',
    topBarBg: 'bg-[#F7F6F0]/95',
    accentBg: 'bg-[#526F58]',
    accentHover: 'hover:bg-[#173D32]',
    accentText: 'text-[#28312F]',
    softTint: 'bg-[#E9D8AF]/45',
    borderAccent: 'border-[#C49A38]/65',
    kpiValueText: 'text-[#28312F]',
    badgeSolid: 'bg-[#C49A38] text-[#28312F]',
  },
  VOLUNTEER: {
    label: 'Volunteer',
    shortDesc: 'Accept pickup and delivery assignments.',
    headerGrad: 'from-[#54283B] via-[#654A61] to-[#7856A6]',
    cardSurface: 'bg-[#FBF9FD]',
    cardBorder: 'border-[#7856A6]/38 ring-1 ring-[#7856A6]/10',
    pageBg: 'bg-[#F1EBF4]',
    topBarBg: 'bg-[#F8F4FA]/95',
    accentBg: 'bg-[#654A61]',
    accentHover: 'hover:bg-[#7856A6]',
    accentText: 'text-[#654A61]',
    softTint: 'bg-[#E9DFF1]/75',
    borderAccent: 'border-[#7856A6]/50',
    kpiValueText: 'text-[#654A61]',
    badgeSolid: 'bg-[#7856A6] text-[#F1E9DA]',
  },
  ORGANISATION_ADMIN: {
    label: 'Operations · Organisation Admin',
    shortDesc: 'Manage centres, approve allocations and coordinate partner transfers.',
    headerGrad: 'from-[#173D32] via-[#187B62] to-[#263A59]',
    cardSurface: 'bg-[#F8FBFA]',
    cardBorder: 'border-[#187B62]/38 ring-1 ring-[#187B62]/10',
    pageBg: 'bg-[#E9F0EC]',
    topBarBg: 'bg-[#F4F8F6]/95',
    accentBg: 'bg-[#187B62]',
    accentHover: 'hover:bg-[#173D32]',
    accentText: 'text-[#187B62]',
    softTint: 'bg-[#D6E9DA]/60',
    borderAccent: 'border-[#B99145]/60',
    kpiValueText: 'text-[#187B62]',
    badgeSolid: 'bg-[#187B62] text-[#F1E9DA]',
  },
  NGO_ADMIN: {
    label: 'Operations · NGO Admin',
    shortDesc: 'Manage centres, approve allocations and coordinate partner transfers.',
    headerGrad: 'from-[#173D32] via-[#187B62] to-[#263A59]',
    cardSurface: 'bg-[#F8FBFA]',
    cardBorder: 'border-[#187B62]/38 ring-1 ring-[#187B62]/10',
    pageBg: 'bg-[#E9F0EC]',
    topBarBg: 'bg-[#F4F8F6]/95',
    accentBg: 'bg-[#187B62]',
    accentHover: 'hover:bg-[#173D32]',
    accentText: 'text-[#187B62]',
    softTint: 'bg-[#D6E9DA]/60',
    borderAccent: 'border-[#B99145]/60',
    kpiValueText: 'text-[#187B62]',
    badgeSolid: 'bg-[#187B62] text-[#F1E9DA]',
  },
  PLATFORM_ADMIN: {
    label: 'Platform Administrator',
    shortDesc: 'Verify partner organisations, oversee allocations and review discrepancies.',
    headerGrad: 'from-[#263A59] via-[#28312F] to-[#173D32]',
    cardSurface: 'bg-[#F8FAFC]',
    cardBorder: 'border-[#536D91]/40 ring-1 ring-[#536D91]/12',
    pageBg: 'bg-[#E7F0F4]',
    topBarBg: 'bg-[#F4F7FA]/95',
    accentBg: 'bg-[#263A59]',
    accentHover: 'hover:bg-[#173D32]',
    accentText: 'text-[#263A59]',
    softTint: 'bg-[#D7E5EF]/75',
    borderAccent: 'border-[#B99145]/60',
    kpiValueText: 'text-[#263A59]',
    badgeSolid: 'bg-[#263A59] text-[#F1E9DA]',
  },
};

const TRANSFER_STAGES = [
  { key: 'REQUESTED', label: 'Requested' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'RESERVED', label: 'Reserved' },
  { key: 'DISPATCHED', label: 'Dispatched' },
  { key: 'RECEIVED', label: 'Received' },
  { key: 'COMPLETED', label: 'Completed' },
];

function getTransferStageIndex(status: string): number {
  switch (status) {
    case 'REQUESTED':
      return 0;
    case 'APPROVED':
      return 1;
    case 'RESERVED':
      return 2;
    case 'DISPATCHED':
      return 3;
    case 'RECEIVED':
    case 'RECONCILIATION_REQUIRED':
      return 4;
    case 'COMPLETED':
      return 5;
    case 'REJECTED':
      return 1;
    default:
      return 0;
  }
}

export function TransferTimeline({ status }: { status: string }) {
  const isDiscrepancy = status === 'RECONCILIATION_REQUIRED';
  const isRejected = status === 'REJECTED';
  const activeIndex = getTransferStageIndex(status);

  return (
    <div className="pt-2">
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {TRANSFER_STAGES.map((stage, idx) => {
          const completed = !isRejected && idx < activeIndex;
          const current = !isRejected && idx === activeIndex;

          let boxClass = 'bg-[#E9ECE5] border-[#28312F]/12 text-[#3E4544]/70';
          if (isRejected && idx <= 1) {
            boxClass = 'bg-[#F0D8D9] border-[#722F45]/45 text-[#54283B] font-semibold';
          } else if (isDiscrepancy && idx === 4) {
            boxClass = 'bg-[#F0D8D9] border-[#722F45]/50 text-[#54283B] font-semibold';
          } else if (completed) {
            boxClass = 'bg-[#D6E9DA] border-[#187B62]/40 text-[#173D32] font-semibold';
          } else if (current) {
            boxClass = 'bg-[#E9DFF1] border-[#7856A6]/55 text-[#654A61] font-bold';
          }

          return (
            <div
              key={stage.key}
              className={`px-2 py-1.5 rounded border text-center text-[11px] leading-tight transition-colors ${boxClass}`}
            >
              <span className="truncate block">
                {isDiscrepancy && idx === 4 ? 'Discrepancy Review' : isRejected && idx === 1 ? 'Declined' : stage.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ToastBanner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'success' | 'warning' | 'error' | 'info';
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;

  const toneStyles = {
    success: 'bg-[#D6E9DA] border-[#187B62]/45 text-[#173D32]',
    warning: 'bg-[#E9D8AF] border-[#C49A38]/60 text-[#60483A]',
    error: 'bg-[#F0D8D9] border-[#722F45]/50 text-[#54283B]',
    info: 'bg-[#D7E5EF] border-[#536D91]/45 text-[#263A59]',
  }[tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      role="status"
      className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 ${toneStyles}`}
    >
      <div className="flex items-center gap-2">
        <Info className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-0.5 rounded hover:bg-black/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </motion.div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-[#28312F]/12 bg-[#FAF7F2] rounded-xl p-8 text-center">
      <div className="w-11 h-11 rounded-xl bg-[#D6E9DA] text-[#173D32] flex items-center justify-center mx-auto mb-3">
        <Package className="w-5 h-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-[#28312F] mb-1">{title}</h3>
      <p className="text-sm text-[#3E4544]/80 max-w-md mx-auto mb-4">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 text-sm font-semibold bg-[#187B62] text-[#F1E9DA] rounded-md hover:bg-[#173D32] transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded-lg bg-[#E9ECE5]/90 animate-pulse border border-[#28312F]/8"
        />
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#28312F]/65 backdrop-blur-[3px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-[#FAF7F2] border border-[#28312F]/15 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#28312F]/10 bg-gradient-to-r from-[#173D32]/5 via-[#263A59]/5 to-[#654A61]/5">
          <h2 className="text-lg font-bold text-[#173D32]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#28312F]/70 hover:text-[#28312F] hover:bg-[#E9ECE5] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </motion.div>
    </div>
  );
}
