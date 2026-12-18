import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';
import { EditorialImage, WinterReliefLogo } from '../components/ui/BrandVisuals';
import { apiRequest } from '../services/apiClient';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'REQUEST' | 'RESET'>('REQUEST');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; devResetCode?: string }>(
        '/auth/forgot-password',
        { method: 'POST', body: { email } }
      );
      setInfoMsg(
        res.devResetCode
          ? `${res.message} Verification reset code: ${res.devResetCode}`
          : res.message
      );
      setStep('RESET');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not issue reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: { email, code, newPassword },
      });
      navigate('/login', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#E7F0F4]">
      <div className="lg:col-span-5 relative bg-gradient-to-br from-[#263A59] via-[#317C7B] to-[#173D32] text-[#F1E9DA] p-8 sm:p-10 flex flex-col justify-between overflow-hidden">
        <EditorialImage
          src="/src/assets/images/login_blanket_stacks_1797516437477.jpg"
          alt="Winter Relief inventory table"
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
            <WinterReliefLogo tone="dark" size="lg" showSubtitle={true} primary="#317C7B" />
          </div>
          <p className="font-serif-display text-2xl text-[#E9D8AF] mb-2">Account Recovery</p>
          <p className="text-sm text-[#D7E5EF] leading-relaxed">
            Request a one-time password recovery code and restore secure access to your Winter Relief workspace.
          </p>
        </div>
        <p className="relative z-10 text-xs text-[#E9D8AF]/85">
          Recovery codes expire automatically to keep your account protected.
        </p>
      </div>

      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-5">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#263A59] text-[#F1E9DA] text-[11px] font-bold mb-2">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Password Recovery</span>
            </span>
            <h1 className="font-serif-display text-3xl text-[#263A59]">
              {step === 'REQUEST' ? 'Forgot Your Password?' : 'Set a New Password'}
            </h1>
            <p className="text-sm text-[#3E4544] mt-1">
              {step === 'REQUEST'
                ? 'Enter the email address associated with your Winter Relief account.'
                : 'Enter the 6-digit recovery code and choose a strong password.'}
            </p>
          </div>

          {errorMsg && (
            <div role="alert" className="p-3.5 rounded-lg border border-[#722F45]/50 bg-[#F0D8D9] text-xs font-semibold text-[#54283B]">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3.5 rounded-lg border border-[#187B62]/45 bg-[#D6E9DA] text-xs font-semibold text-[#173D32]">
              {infoMsg}
            </div>
          )}

          {step === 'REQUEST' ? (
            <form onSubmit={handleRequestCode} className="bg-[#FAF7F2] border border-[#536D91]/25 rounded-xl p-6 space-y-4 shadow-sm">
              <div>
                <label className="block text-xs font-bold mb-1.5">Account Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organisation.org"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 text-sm font-bold rounded-lg bg-[#263A59] text-[#F1E9DA] hover:bg-[#317C7B] transition-colors"
              >
                {loading ? 'Issuing code...' : 'Send Recovery Code'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="bg-[#FAF7F2] border border-[#536D91]/25 rounded-xl p-6 space-y-4 shadow-sm">
              <div>
                <label className="block text-xs font-bold mb-1.5">Recovery Code</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="6-digit code"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-data rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">New Password (minimum 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#28312F]/20 bg-white"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 text-sm font-bold rounded-lg bg-[#187B62] text-[#F1E9DA] hover:bg-[#173D32] transition-colors"
                >
                  {loading ? 'Updating...' : 'Update Password'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('REQUEST')}
                  className="px-4 py-2.5 text-xs font-semibold text-[#263A59]"
                >
                  Resend
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center justify-between text-xs text-[#3E4544]">
            <Link to="/login" className="font-semibold text-[#263A59] hover:underline">
              Return to Sign In
            </Link>
            <Link to="/verify-email" className="inline-flex items-center gap-1 font-semibold text-[#317C7B] hover:underline">
              <MailCheck className="w-3.5 h-3.5" />
              <span>Verify email instead</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
