import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { EditorialImage, WinterReliefLogo } from '../components/ui/BrandVisuals';
import { apiRequest, ApiClientError } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import type { AuthUser, UserRole } from '../types/domain';

type LoginPortalRole = 'DONOR' | 'SHELTER' | 'OPERATIONS' | 'VOLUNTEER' | 'PLATFORM_ADMIN';

interface PortalOption {
  portalRole: LoginPortalRole;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  selectedClass: string;
  cardSurface: string;
  cardBorder: string;
  accentBg: string;
  accentHover: string;
  accentText: string;
  badgeSolid: string;
}

const PUBLIC_PORTAL_OPTIONS: PortalOption[] = [
  {
    portalRole: 'DONOR',
    label: 'Donor',
    description: 'Donate winter essentials and track your contributions.',
    icon: HeartHandshake,
    selectedClass: 'bg-[#C87858] text-[#FAF5EE] border-[#B95F35] shadow-md',
    cardSurface: 'bg-[#FAF5EE]',
    cardBorder: 'border-[#C87858]/30',
    accentBg: 'bg-[#C87858]',
    accentHover: 'hover:bg-[#B95F35]',
    accentText: 'text-[#B95F35]',
    badgeSolid: 'bg-[#C87858] text-[#FAF5EE]',
  },
  {
    portalRole: 'SHELTER',
    label: 'Shelter / NGO',
    description: 'Submit winter requirements and track incoming support.',
    icon: ShieldCheck,
    selectedClass: 'bg-[#173D32] text-[#F1E9DA] border-[#187B62] shadow-md',
    cardSurface: 'bg-[#F5F9F5]',
    cardBorder: 'border-[#187B62]/25',
    accentBg: 'bg-[#173D32]',
    accentHover: 'hover:bg-[#187B62]',
    accentText: 'text-[#173D32]',
    badgeSolid: 'bg-[#187B62] text-[#F1E9DA]',
  },
  {
    portalRole: 'OPERATIONS',
    label: 'Operations',
    description: 'Receive donations, inspect items and manage inventory.',
    icon: PackageCheck,
    selectedClass: 'bg-[#3E4544] text-[#F1E9DA] border-[#C49A38] shadow-md',
    cardSurface: 'bg-[#F7F6F0]',
    cardBorder: 'border-[#92905D]/35',
    accentBg: 'bg-[#526F58]',
    accentHover: 'hover:bg-[#173D32]',
    accentText: 'text-[#187B62]',
    badgeSolid: 'bg-[#3E4544] text-[#E9D8AF]',
  },
  {
    portalRole: 'VOLUNTEER',
    label: 'Volunteer',
    description: 'Accept pickup and delivery assignments.',
    icon: Truck,
    selectedClass: 'bg-[#654A61] text-[#F1E9DA] border-[#7856A6] shadow-md',
    cardSurface: 'bg-[#F8F4FA]',
    cardBorder: 'border-[#7856A6]/30',
    accentBg: 'bg-[#654A61]',
    accentHover: 'hover:bg-[#7856A6]',
    accentText: 'text-[#654A61]',
    badgeSolid: 'bg-[#7856A6] text-[#F1E9DA]',
  },
];

const ADMIN_PORTAL_META: PortalOption = {
  portalRole: 'PLATFORM_ADMIN',
  label: 'Platform Administrator',
  description: 'Verify organisations, oversee allocations and review discrepancies.',
  icon: ShieldAlert,
  selectedClass: 'bg-[#263A59] text-[#F1E9DA] border-[#536D91] shadow-md',
  cardSurface: 'bg-[#F4F7FA]',
  cardBorder: 'border-[#536D91]/30',
  accentBg: 'bg-[#263A59]',
  accentHover: 'hover:bg-[#173D32]',
  accentText: 'text-[#263A59]',
  badgeSolid: 'bg-[#263A59] text-[#F1E9DA]',
};

function resolveInitialPortal(paramRole: string | null): LoginPortalRole {
  if (
    paramRole === 'COLLECTION_MANAGER' ||
    paramRole === 'ORGANISATION_ADMIN' ||
    paramRole === 'NGO_ADMIN' ||
    paramRole === 'OPERATIONS'
  ) {
    return 'OPERATIONS';
  }
  if (paramRole === 'SHELTER' || paramRole === 'VOLUNTEER' || paramRole === 'PLATFORM_ADMIN') {
    return paramRole;
  }
  return 'DONOR';
}

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticatedSession } = useAuth();

  const [selectedRole, setSelectedRole] = useState<LoginPortalRole>(() =>
    resolveInitialPortal(searchParams.get('role'))
  );
  const [mode, setMode] = useState<'LOGIN' | 'VERIFY' | 'CLAIM_ADMIN'>('LOGIN');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [adminClaimRequired, setAdminClaimRequired] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);

  useEffect(() => {
    apiRequest<{ platformAdminClaimRequired: boolean; demoMode?: boolean }>('/system/aws-status')
      .then((res) => {
        setAdminClaimRequired(res.platformAdminClaimRequired);
        setDemoMode(Boolean(res.demoMode));
      })
      .catch(() => {
        setAdminClaimRequired(false);
        setDemoMode(false);
      });
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: AuthUser;
        token: string;
        refreshToken?: string;
        actualRole: UserRole;
      }>('/auth/login', {
        method: 'POST',
        body: { email, password, selectedRole },
      });
      setAuthenticatedSession(res.user, res.token, undefined, res.refreshToken);
      navigate(getDashboardPathForRole(res.actualRole), { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError && err.message.includes('verify your email')) {
        setMode('VERIFY');
        setInfoMsg('Your account is awaiting email verification. Enter your 6-digit code.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Sign in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string; refreshToken?: string }>(
        '/auth/verify',
        {
          method: 'POST',
          body: { email, code },
        }
      );
      if (res.token) {
        setAuthenticatedSession(res.user, res.token, undefined, res.refreshToken);
        navigate(getDashboardPathForRole(res.user.role), { replace: true });
      } else {
        setMode('LOGIN');
        setInfoMsg('Email verified! Please sign in with your password.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string; refreshToken?: string }>(
        '/auth/bootstrap-admin',
        {
          method: 'POST',
          body: { email, fullName, password, passcode: passcode || undefined },
        }
      );
      setAuthenticatedSession(res.user, res.token, undefined, res.refreshToken);
      navigate('/dashboard/admin', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Administrator setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const activeMeta =
    selectedRole === 'PLATFORM_ADMIN'
      ? ADMIN_PORTAL_META
      : PUBLIC_PORTAL_OPTIONS.find((p) => p.portalRole === selectedRole) || PUBLIC_PORTAL_OPTIONS[0];

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#E9ECE5]">
      {/* Left Brand Split Panel */}
      <div className="lg:col-span-5 relative min-h-[300px] lg:min-h-screen bg-[#173D32] text-[#F1E9DA] overflow-hidden flex flex-col justify-between p-8 sm:p-10">
        <EditorialImage
          src="/src/assets/images/login_blanket_stacks_1797516437477.jpg"
          alt="Neatly folded wool blankets stacked at a winter relief centre"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
          fallbackTitle="Winter Relief Supply Centre"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#173D32]/90 via-[#173D32]/70 to-[#28312F]/95" />
        <div
          aria-hidden="true"
          className="absolute inset-4 rounded-2xl border border-[#E9D8AF]/20 pointer-events-none"
        />

        <div className="relative z-10">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#E9D8AF] hover:text-[#F1E9DA] mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>

          <div className="mb-5">
            <WinterReliefLogo tone="dark" size="lg" showSubtitle={true} primary="#187B62" />
          </div>

          <p className="text-sm sm:text-base text-[#F1E9DA]/95 max-w-md leading-relaxed">
            Every Donation Counts. Every Winter Need Matters. Sign in to coordinate pledges,
            physical quality checks, verified shelter requests, and community deliveries.
          </p>
        </div>

        <div className="relative z-10 mt-10 pt-5 border-t border-[#E9D8AF]/25 text-xs text-[#D6E9DA] bg-[#173D32]/60 backdrop-blur-[2px] rounded-xl p-4 border">
          <p className="font-semibold text-[#E9D8AF] mb-1">Accountable Winter Logistics</p>
          <p className="leading-relaxed">
            Every donated batch is physically verified before allocation and confirmed upon delivery
            to protect shelters, donors, and community volunteers alike.
          </p>
        </div>
      </div>

      {/* Right Authentication Workspace */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-xl">
          <div className="mb-6">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className={`inline-block px-2.5 py-1 rounded text-[11px] font-bold ${activeMeta.badgeSolid}`}>
                {activeMeta.label}
              </span>
              {demoMode && (
                <span className="inline-block px-2.5 py-1 rounded border border-[#C49A38]/60 bg-[#E9D8AF]/80 text-[#60483A] text-[11px] font-semibold">
                  Demo Environment
                </span>
              )}
            </div>
            <h1 className="font-serif-display text-3xl text-[#173D32] mb-1">
              {mode === 'CLAIM_ADMIN'
                ? 'Initial Platform Administrator Setup'
                : mode === 'VERIFY'
                ? 'Verify Your Email'
                : 'Sign In to Winter Relief'}
            </h1>
            <p className="text-sm text-[#3E4544]">{activeMeta.description}</p>
          </div>

          {mode === 'LOGIN' && selectedRole !== 'PLATFORM_ADMIN' && (
            <div className="mb-6">
              <p className="text-xs font-bold text-[#28312F] mb-2.5">Select Your Role</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PUBLIC_PORTAL_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = selectedRole === item.portalRole;
                  return (
                    <button
                      key={item.portalRole}
                      type="button"
                      onClick={() => {
                        setSelectedRole(item.portalRole);
                        setErrorMsg(null);
                      }}
                      className={`p-3.5 rounded-xl border text-left transition-all ${
                        active
                          ? item.selectedClass
                          : 'bg-[#FAF7F2] text-[#28312F] border-[#28312F]/15 hover:border-[#28312F]/40'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-bold">{item.label}</span>
                      </div>
                      <p
                        className={`text-[11px] leading-snug ${
                          active ? 'text-[#F1E9DA]/90' : 'text-[#3E4544]'
                        }`}
                      >
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {selectedRole === 'PLATFORM_ADMIN' && mode === 'LOGIN' && (
            <div className="mb-4 flex items-center justify-between gap-3 p-3 rounded-xl bg-[#D7E5EF]/75 border border-[#536D91]/35 text-xs text-[#263A59]">
              <span className="font-semibold">Signing in to protected Platform Administrator access.</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedRole('DONOR');
                  setErrorMsg(null);
                }}
                className="font-bold underline shrink-0"
              >
                Standard Roles
              </button>
            </div>
          )}

          {selectedRole === 'PLATFORM_ADMIN' && adminClaimRequired && mode === 'LOGIN' && (
            <div className="mb-5 p-4 rounded-xl border border-[#C49A38] bg-[#E9D8AF]/65 text-xs text-[#28312F] flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#B95F35] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Initial Administrator Setup Available</p>
                  <p className="text-[#3E4544]">
                    No Platform Administrator account exists yet. Complete one-time setup.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMode('CLAIM_ADMIN')}
                className="px-3.5 py-2 rounded-lg bg-[#263A59] text-[#F1E9DA] font-semibold whitespace-nowrap shrink-0"
              >
                Set Up Admin
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-lg border border-[#722F45]/50 bg-[#F0D8D9] text-xs font-semibold text-[#54283B]"
            >
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="mb-4 p-3.5 rounded-lg border border-[#187B62]/45 bg-[#D6E9DA] text-xs font-semibold text-[#173D32]">
              {infoMsg}
            </div>
          )}

          {mode === 'LOGIN' && (
            <form
              onSubmit={handleLogin}
              className={`space-y-4 ${activeMeta.cardSurface} border ${activeMeta.cardBorder} rounded-xl p-6 shadow-sm`}
            >
              <div>
                <label htmlFor="login-email" className="block text-xs font-bold text-[#28312F] mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organisation.org"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="block text-xs font-bold text-[#28312F]">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className={`text-xs font-semibold hover:underline ${activeMeta.accentText}`}
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2.5 p-1 text-[#3E4544] hover:text-[#28312F]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full py-2.5 px-4 text-sm font-bold rounded-lg text-[#F1E9DA] disabled:opacity-60 transition-colors ${activeMeta.accentBg} ${activeMeta.accentHover}`}
              >
                {loading ? 'Signing in...' : `Sign In as ${activeMeta.label}`}
              </button>

              <div className="pt-3 border-t border-[#28312F]/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#3E4544]">
                {selectedRole !== 'PLATFORM_ADMIN' ? (
                  <span>
                    New to Winter Relief?{' '}
                    <Link
                      to={`/register?role=${selectedRole}`}
                      className={`font-bold hover:underline ${activeMeta.accentText}`}
                    >
                      Create Account
                    </Link>
                  </span>
                ) : (
                  <span>Protected administrator login</span>
                )}
                <Link
                  to="/verify-email"
                  className={`font-semibold hover:underline ${activeMeta.accentText}`}
                >
                  Verify Email Code
                </Link>
              </div>
            </form>
          )}

          {mode === 'LOGIN' && selectedRole !== 'PLATFORM_ADMIN' && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => {
                  setSelectedRole('PLATFORM_ADMIN');
                  setErrorMsg(null);
                }}
                className="text-xs font-medium text-[#3E4544]/80 hover:text-[#263A59] hover:underline"
              >
                Platform Administrator Sign In
              </button>
            </div>
          )}

          {demoMode && mode === 'LOGIN' && (
            <div className="mt-5 rounded-xl border border-[#C49A38]/55 bg-[#FAF7F2] shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDemoAccounts((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#60483A] bg-[#E9D8AF]/45 hover:bg-[#E9D8AF]/70 transition-colors"
              >
                <span>Demo Accounts (Demo Environment Only)</span>
                <span className="font-mono-data text-[11px]">
                  {showDemoAccounts ? 'Hide' : 'View Credentials'}
                </span>
              </button>
              {showDemoAccounts && (
                <div className="p-4 space-y-2 border-t border-[#C49A38]/35 text-xs">
                  <p className="text-[11px] text-[#3E4544] mb-2">
                    Select any demonstration account to fill email and password, then submit via standard authentication.
                  </p>
                  {[
                    {
                      portalRole: 'DONOR' as LoginPortalRole,
                      label: 'Donor · Aarav Mehta',
                      email: 'donor@winterrelief.demo',
                      pass: 'Donor@2026Demo',
                    },
                    {
                      portalRole: 'SHELTER' as LoginPortalRole,
                      label: 'Shelter / NGO · Hope Winter Shelter',
                      email: 'shelter@winterrelief.demo',
                      pass: 'Shelter@2026Demo',
                    },
                    {
                      portalRole: 'OPERATIONS' as LoginPortalRole,
                      label: 'Operations · Mumbai Central Collection Hub',
                      email: 'operations@winterrelief.demo',
                      pass: 'Operations@2026Demo',
                    },
                    {
                      portalRole: 'VOLUNTEER' as LoginPortalRole,
                      label: 'Volunteer · Riya Sharma',
                      email: 'volunteer@winterrelief.demo',
                      pass: 'Volunteer@2026Demo',
                    },
                    {
                      portalRole: 'PLATFORM_ADMIN' as LoginPortalRole,
                      label: 'Platform Administrator',
                      email: 'admin@winterrelief.demo',
                      pass: 'Admin@2026Demo',
                    },
                  ].map((acct) => (
                    <div
                      key={acct.email}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-[#28312F]/12 bg-white"
                    >
                      <div>
                        <p className="font-bold text-[#28312F]">{acct.label}</p>
                        <p className="font-mono-data text-[11px] text-[#3E4544]">
                          {acct.email} · {acct.pass}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRole(acct.portalRole);
                          setEmail(acct.email);
                          setPassword(acct.pass);
                          setErrorMsg(null);
                        }}
                        className="px-3 py-1.5 rounded-md bg-[#28312F] text-[#F1E9DA] font-semibold hover:bg-[#187B62] transition-colors whitespace-nowrap"
                      >
                        Fill Credentials
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mode === 'VERIFY' && (
            <form onSubmit={handleVerify} className="space-y-4 bg-[#FAF7F2] border border-[#28312F]/15 rounded-xl p-6">
              <div>
                <label className="block text-xs font-bold mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">6-Digit Verification Code</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 text-sm font-bold rounded-lg bg-[#187B62] text-[#F1E9DA]"
                >
                  {loading ? 'Verifying...' : 'Verify & Continue'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('LOGIN')}
                  className="px-4 py-2.5 text-sm font-semibold text-[#28312F]"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {mode === 'CLAIM_ADMIN' && (
            <form onSubmit={handleClaimAdmin} className="space-y-4 bg-[#F4F7FA] border border-[#B99145]/60 rounded-xl p-6">
              <div className="flex items-center gap-2 text-xs font-bold text-[#263A59]">
                <KeyRound className="w-4 h-4 text-[#B99145]" />
                <span>One-Time Platform Administrator Setup</span>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">Administrator Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">Password (minimum 10 characters)</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">
                  Setup Passcode (if required)
                </label>
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Optional unless configured"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 text-sm font-bold rounded-lg bg-[#263A59] text-[#F1E9DA]"
                >
                  {loading ? 'Creating Account...' : 'Complete Admin Setup'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('LOGIN')}
                  className="px-4 py-2.5 text-sm font-semibold text-[#28312F]"
                >
                  Back
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
