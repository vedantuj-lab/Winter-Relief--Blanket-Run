import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import {
  EditorialImage,
  ROLE_ACCENTS,
  WinterReliefLogo,
} from '../components/ui/BrandVisuals';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import type { AuthUser, UserRole } from '../types/domain';

type PublicRole =
  | 'DONOR'
  | 'SHELTER'
  | 'COLLECTION_MANAGER'
  | 'VOLUNTEER'
  | 'ORGANISATION_ADMIN'
  | 'NGO_ADMIN';
type PortalGroup = 'DONOR' | 'SHELTER' | 'OPERATIONS' | 'VOLUNTEER';

const PORTAL_GROUPS: Array<{
  group: PortalGroup;
  label: string;
  summary: string;
  defaultRole: PublicRole;
}> = [
  {
    group: 'DONOR',
    label: 'Donor',
    summary: 'Donate winter essentials and track your contributions.',
    defaultRole: 'DONOR',
  },
  {
    group: 'SHELTER',
    label: 'Shelter / NGO',
    summary: 'Submit winter requirements and track incoming support.',
    defaultRole: 'SHELTER',
  },
  {
    group: 'OPERATIONS',
    label: 'Operations',
    summary: 'Receive donations, inspect items and manage inventory.',
    defaultRole: 'COLLECTION_MANAGER',
  },
  {
    group: 'VOLUNTEER',
    label: 'Volunteer',
    summary: 'Accept pickup and delivery assignments.',
    defaultRole: 'VOLUNTEER',
  },
];

function resolveInitialRole(paramRole: string | null): PublicRole {
  if (
    paramRole === 'SHELTER' ||
    paramRole === 'COLLECTION_MANAGER' ||
    paramRole === 'VOLUNTEER' ||
    paramRole === 'ORGANISATION_ADMIN' ||
    paramRole === 'NGO_ADMIN'
  ) {
    return paramRole;
  }
  if (paramRole === 'OPERATIONS') return 'COLLECTION_MANAGER';
  return 'DONOR';
}

export default function RegisterPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticatedSession } = useAuth();

  const [role, setRole] = useState<PublicRole>(() => resolveInitialRole(searchParams.get('role')));
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Org / Shelter / Centre fields
  const [organisationName, setOrganisationName] = useState('');
  const [organisationCity, setOrganisationCity] = useState('Mumbai');
  const [organisationRegion, setOrganisationRegion] = useState('Maharashtra');
  const [organisationAddress, setOrganisationAddress] = useState('');
  const [verificationDocumentRef, setVerificationDocumentRef] = useState('');

  // Volunteer fields
  const [serviceArea, setServiceArea] = useState('Mumbai Metropolitan');
  const [carryingCapacity, setCarryingCapacity] = useState('Hatchback · Up to 25 blankets');
  const [volunteerAvailable, setVolunteerAvailable] = useState(true);

  // Verification step
  const [verificationCode, setVerificationCode] = useState('');
  const [codeHint, setCodeHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const roleAccent = ROLE_ACCENTS[role];
  const activeGroup: PortalGroup =
    role === 'COLLECTION_MANAGER' || role === 'ORGANISATION_ADMIN' || role === 'NGO_ADMIN'
      ? 'OPERATIONS'
      : role;
  const needsOrgOnboarding =
    role === 'SHELTER' ||
    role === 'COLLECTION_MANAGER' ||
    role === 'ORGANISATION_ADMIN' ||
    role === 'NGO_ADMIN';

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: AuthUser;
        verificationRequired: boolean;
        devVerificationCode?: string;
      }>('/auth/register', {
        method: 'POST',
        body: {
          email,
          password,
          fullName,
          phone: phone || undefined,
          role,
          organisationName: needsOrgOnboarding ? organisationName : undefined,
          organisationType:
            role === 'SHELTER'
              ? 'SHELTER'
              : role === 'COLLECTION_MANAGER'
              ? 'COLLECTION_CENTRE'
              : role === 'ORGANISATION_ADMIN' || role === 'NGO_ADMIN'
              ? 'NGO'
              : undefined,
          organisationCity: needsOrgOnboarding ? organisationCity : undefined,
          organisationRegion: needsOrgOnboarding ? organisationRegion : undefined,
          organisationAddress: needsOrgOnboarding ? organisationAddress : undefined,
          verificationDocumentRef: needsOrgOnboarding ? verificationDocumentRef : undefined,
          serviceArea: role === 'VOLUNTEER' ? serviceArea : undefined,
          carryingCapacity: role === 'VOLUNTEER' ? carryingCapacity : undefined,
          volunteerAvailable: role === 'VOLUNTEER' ? volunteerAvailable : undefined,
        },
      });
      if (res.devVerificationCode) {
        setCodeHint(res.devVerificationCode);
      }
      setStep(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string; refreshToken?: string }>(
        '/auth/verify',
        {
          method: 'POST',
          body: { email, code: verificationCode },
        }
      );
      if (res.token) {
        setAuthenticatedSession(res.user, res.token, undefined, res.refreshToken);
        navigate(getDashboardPathForRole(res.user.role as UserRole), { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen grid grid-cols-1 lg:grid-cols-12 ${roleAccent.pageBg}`}>
      <div
        className={`lg:col-span-5 relative bg-gradient-to-br ${roleAccent.headerGrad} text-[#F1E9DA] p-8 sm:p-10 flex flex-col justify-between overflow-hidden`}
      >
        <EditorialImage
          src="/src/assets/images/login_blanket_stacks_1797516437477.jpg"
          alt="Stacked thermal blankets in a winter relief centre"
          className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
        />
        <div className="relative z-10">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#E9D8AF] hover:text-[#F1E9DA] mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <div className="mb-4">
            <WinterReliefLogo tone="dark" size="lg" showSubtitle={true} primary="#187B62" />
          </div>
          <p className="font-serif-display text-2xl text-[#E9D8AF] mb-2">Join the Network</p>
          <p className="text-sm text-[#F1E9DA]/90 leading-relaxed">
            Create your account to contribute winter essentials, coordinate relief inventory,
            support shelters, or deliver warm supplies across the community.
          </p>
        </div>

        <div className="relative z-10 mt-10 space-y-3 text-xs">
          {[
            { num: 1, label: 'Role & Account Details' },
            {
              num: 2,
              label: needsOrgOnboarding
                ? 'Organisation Details'
                : role === 'VOLUNTEER'
                ? 'Volunteer Profile'
                : 'Privacy Safeguards',
            },
            { num: 3, label: 'Email Verification' },
          ].map((s) => (
            <div key={s.num} className="flex items-center gap-3">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center font-mono-data font-bold ${
                  step >= s.num
                    ? 'bg-[#E9D8AF] text-[#28312F]'
                    : 'border border-[#F1E9DA]/35 text-[#F1E9DA]/65'
                }`}
              >
                {step > s.num ? <CheckCircle2 className="w-4 h-4" /> : s.num}
              </span>
              <span className={step === s.num ? 'font-bold text-[#F1E9DA]' : 'text-[#F1E9DA]/75'}>
                {s.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-xl">
          <span className={`inline-block px-2.5 py-1 rounded text-[11px] font-bold mb-2 ${roleAccent.badgeSolid}`}>
            {roleAccent.label}
          </span>
          <h1 className="font-serif-display text-3xl text-[#173D32] mb-1">Create Your Account</h1>
          <p className="text-sm text-[#3E4544] mb-6">
            Step {step} of 3 · {PORTAL_GROUPS.find((g) => g.group === activeGroup)?.summary}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-lg border border-[#722F45]/50 bg-[#F0D8D9] text-xs font-semibold text-[#54283B]"
            >
              {errorMsg}
            </div>
          )}

          {step === 1 && (
            <div className={`${roleAccent.cardSurface} border ${roleAccent.cardBorder} rounded-xl p-6 space-y-5 shadow-sm`}>
              <div>
                <label className="block text-xs font-bold mb-2">Choose Role</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PORTAL_GROUPS.map((g) => {
                    const accent = ROLE_ACCENTS[g.defaultRole];
                    const active = activeGroup === g.group;
                    return (
                      <button
                        key={g.group}
                        type="button"
                        onClick={() => setRole(g.defaultRole)}
                        className={`px-3.5 py-2.5 rounded-lg border text-left text-xs font-bold transition-colors ${
                          active
                            ? `${accent.accentBg} text-[#F1E9DA] border-transparent shadow-sm`
                            : 'bg-white text-[#28312F] border-[#28312F]/15 hover:border-[#28312F]/40'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeGroup === 'OPERATIONS' && (
                <div className="p-3.5 rounded-lg bg-white border border-[#92905D]/30 space-y-2">
                  <p className="text-xs font-bold text-[#28312F]">Operations Account Type</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRole('COLLECTION_MANAGER')}
                      className={`p-2.5 rounded-lg border text-left text-xs ${
                        role === 'COLLECTION_MANAGER'
                          ? 'bg-[#526F58] text-[#F1E9DA] border-transparent font-bold'
                          : 'bg-[#FAF7F2] text-[#28312F] border-[#28312F]/15'
                      }`}
                    >
                      Collection Centre Manager
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('ORGANISATION_ADMIN')}
                      className={`p-2.5 rounded-lg border text-left text-xs ${
                        role === 'ORGANISATION_ADMIN'
                          ? 'bg-[#187B62] text-[#F1E9DA] border-transparent font-bold'
                          : 'bg-[#FAF7F2] text-[#28312F] border-[#28312F]/15'
                      }`}
                    >
                      Organisation Administrator
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">Password (minimum 8 characters)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Link to="/login" className={`text-xs font-bold hover:underline ${roleAccent.accentText}`}>
                  Already have an account? Sign in
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (!fullName.trim() || !email.trim() || password.length < 8) {
                      setErrorMsg('Please complete name, email, and an 8+ character password.');
                      return;
                    }
                    setErrorMsg(null);
                    setStep(2);
                  }}
                  className={`px-5 py-2.5 text-sm font-bold rounded-lg text-[#F1E9DA] ${roleAccent.accentBg} ${roleAccent.accentHover}`}
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <form
              onSubmit={handleRegisterSubmit}
              className={`${roleAccent.cardSurface} border ${roleAccent.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}
            >
              {needsOrgOnboarding && (
                <>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">
                      {role === 'SHELTER'
                        ? 'Shelter / NGO Name'
                        : role === 'COLLECTION_MANAGER'
                        ? 'Collection Centre Name'
                        : 'Organisation Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={organisationName}
                      onChange={(e) => setOrganisationName(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold mb-1.5">City</label>
                      <input
                        type="text"
                        required
                        value={organisationCity}
                        onChange={(e) => setOrganisationCity(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1.5">Region</label>
                      <input
                        type="text"
                        required
                        value={organisationRegion}
                        onChange={(e) => setOrganisationRegion(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">Operational Address</label>
                    <input
                      type="text"
                      required
                      value={organisationAddress}
                      onChange={(e) => setOrganisationAddress(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">
                      Registration / Permit Reference (optional)
                    </label>
                    <input
                      type="text"
                      value={verificationDocumentRef}
                      onChange={(e) => setVerificationDocumentRef(e.target.value)}
                      placeholder="NGO Reg No. or Shelter Permit ID"
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                    />
                  </div>
                </>
              )}

              {role === 'VOLUNTEER' && (
                <>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">Service Area / City</label>
                    <input
                      type="text"
                      required
                      value={serviceArea}
                      onChange={(e) => setServiceArea(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">Transport &amp; Carrying Capacity</label>
                    <input
                      type="text"
                      required
                      value={carryingCapacity}
                      onChange={(e) => setCarryingCapacity(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-sm text-[#28312F]">
                    <input
                      type="checkbox"
                      checked={volunteerAvailable}
                      onChange={(e) => setVolunteerAvailable(e.target.checked)}
                      className="rounded border-[#28312F]/30"
                    />
                    <span>Mark me available for delivery assignments right after verification</span>
                  </label>
                </>
              )}

              {role === 'DONOR' && (
                <div className="p-4 rounded-lg bg-[#E7B49B]/35 border border-[#C87858]/35 text-xs text-[#28312F] space-y-1">
                  <p className="font-bold text-[#B95F35]">Privacy &amp; Donation Tracking</p>
                  <p>
                    Your private pickup street address is never displayed on public maps and is shared
                    only with authorised collection personnel when you request a pickup.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 text-sm font-semibold text-[#28312F]"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className={`px-5 py-2.5 text-sm font-bold rounded-lg text-[#F1E9DA] ${roleAccent.accentBg} ${roleAccent.accentHover}`}
                >
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form
              onSubmit={handleVerifySubmit}
              className={`${roleAccent.cardSurface} border ${roleAccent.cardBorder} rounded-xl p-6 space-y-4 shadow-sm`}
            >
              {codeHint && (
                <div className="p-3.5 rounded-lg border border-[#187B62]/45 bg-[#D6E9DA] text-xs text-[#173D32]">
                  <p className="font-bold">Account Verification Code</p>
                  <p className="mt-1">
                    Enter code:{' '}
                    <span className="font-mono-data font-bold text-sm">{codeHint}</span>
                  </p>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold mb-1.5">Enter 6-Digit Email Code</label>
                <input
                  type="text"
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className={`w-full py-2.5 text-sm font-bold rounded-lg text-[#F1E9DA] ${roleAccent.accentBg} ${roleAccent.accentHover}`}
              >
                {loading ? 'Verifying...' : 'Verify Email & Open Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
