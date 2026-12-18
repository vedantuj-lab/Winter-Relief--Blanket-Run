import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { EditorialImage, WinterReliefLogo } from '../components/ui/BrandVisuals';
import { apiRequest } from '../services/apiClient';
import { getDashboardPathForRole, useAuth } from '../contexts/AuthContext';
import type { AuthUser } from '../types/domain';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setAuthenticatedSession } = useAuth();

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [code, setCode] = useState(searchParams.get('code') || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
        navigate('/login', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Email verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#ECF2EC]">
      <div className="lg:col-span-5 relative bg-gradient-to-br from-[#173D32] via-[#187B62] to-[#526F58] text-[#F1E9DA] p-8 sm:p-10 flex flex-col justify-between overflow-hidden">
        <EditorialImage
          src="/src/assets/images/login_blanket_stacks_1797516437477.jpg"
          alt="Winter Relief supply sorting"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <div className="relative z-10">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#E9D8AF] hover:text-[#F1E9DA] mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
          <div className="mb-4">
            <WinterReliefLogo tone="dark" size="lg" showSubtitle={true} primary="#187B62" />
          </div>
          <p className="font-serif-display text-2xl text-[#E9D8AF] mb-2">Email Verification</p>
          <p className="text-sm text-[#D6E9DA] leading-relaxed">
            Confirm your 6-digit verification code to activate your Winter Relief portal session.
          </p>
        </div>
        <p className="relative z-10 text-xs text-[#E9D8AF]/85">
          Email verification keeps donor, shelter, and volunteer accounts protected.
        </p>
      </div>

      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-5">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#187B62] text-[#F1E9DA] text-[11px] font-bold mb-2">
              <MailCheck className="w-3.5 h-3.5" />
              <span>Account Activation</span>
            </span>
            <h1 className="font-serif-display text-3xl text-[#173D32]">Verify Your Email</h1>
            <p className="text-sm text-[#3E4544] mt-1">
              Enter your registered email and the 6-digit code provided during sign-up.
            </p>
          </div>

          {errorMsg && (
            <div role="alert" className="p-3.5 rounded-lg border border-[#722F45]/50 bg-[#F0D8D9] text-xs font-semibold text-[#54283B]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleVerify} className="bg-[#FAF7F2] border border-[#187B62]/25 rounded-xl p-6 space-y-4 shadow-sm">
            <div>
              <label className="block text-xs font-bold mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@organisation.org"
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
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32] transition-colors"
            >
              {loading ? 'Verifying...' : 'Verify Email & Enter Workspace'}
            </button>
          </form>

          <div className="flex items-center justify-between text-xs text-[#3E4544]">
            <Link to="/login" className="font-semibold text-[#173D32] hover:underline">
              Return to Sign In
            </Link>
            <Link to="/register" className="font-semibold text-[#187B62] hover:underline">
              Need an account? Register
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
