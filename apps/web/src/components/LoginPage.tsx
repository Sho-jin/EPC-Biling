import React, { useState } from 'react';
import { HardHat, LockKeyhole, Mail, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login, authError } = useAuth();
  const [emailOrMobile, setEmailOrMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError(null);
    try {
      await login(emailOrMobile, password);
    } catch (error: any) {
      setLocalError(error?.message || authError || 'Sign in failed. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="bg-slate-950 px-8 py-8 text-center text-white">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-600">
            <HardHat className="h-8 w-8 text-amber-300" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">EPC BillFlow</h1>
          <p className="mt-2 text-sm text-slate-300">Government EPC Measurement &amp; Approval System</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-7 py-8">
          <div className="text-center">
            <h2 className="text-xl font-semibold text-slate-900">Welcome Back</h2>
            <p className="mt-1 text-sm text-slate-500">Sign in to access your organisation workspace.</p>
          </div>

          {(localError || authError) && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              {localError || authError}
            </div>
          )}

          <div>
            <label htmlFor="login-identity" className="mb-1.5 block text-sm font-medium text-slate-700">Email or Mobile</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-identity"
                autoComplete="username"
                type="text"
                required
                value={emailOrMobile}
                onChange={(event) => setEmailOrMobile(event.target.value)}
                placeholder="Enter your registered email or mobile"
                className="w-full rounded-lg border border-slate-300 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium text-slate-700">Password</label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-password"
                autoComplete="current-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-slate-300 py-3 pl-10 pr-11 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>

          <div className="flex items-start justify-center gap-2 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Secure access for authorised users only. Contact your organisation administrator if you need an account or password reset.</span>
          </div>
        </form>
      </section>
    </main>
  );
};
