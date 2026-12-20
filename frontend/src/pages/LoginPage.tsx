import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/endpoints';
import type { RegisterPayload, TenantRole } from '../api/types';
import { useAuth } from '../auth/AuthContext';

const TENANT_ROLES: { value: TenantRole; label: string }[] = [
  { value: 'WAREHOUSE_MANAGER', label: 'Warehouse Manager' },
  { value: 'SALES_OPERATOR', label: 'Sales Operator' },
  { value: 'AUDITOR', label: 'Auditor' },
  { value: 'ORG_ADMIN', label: 'Organization Admin' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const { login, user } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [joinMode, setJoinMode] = useState<'create' | 'slug'>('create');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationSlug, setOrganizationSlug] = useState('');
  const [role, setRole] = useState<TenantRole>('WAREHOUSE_MANAGER');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isAuthenticated = Boolean(user);
  const isAdmin =
    isAuthenticated &&
    (user?.role === 'ORG_ADMIN' || user?.role === 'PLATFORM_ADMIN');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        navigate('/', { replace: true });
        return;
      }

      const payload: RegisterPayload = {
        email: email.trim(),
        password,
        full_name: fullName.trim(),
      };

      if (isAdmin && user?.organization != null) {
        payload.organization_id = user.organization;
        payload.role = role;
      } else if (joinMode === 'slug') {
        payload.organization_slug = organizationSlug.trim();
      } else {
        payload.organization_name = organizationName.trim();
      }

      const authRes = await authApi.register(payload);
      if (authRes?.access) {
        localStorage.setItem('access_token', authRes.access);
        if (authRes.refresh) {
          localStorage.setItem('refresh_token', authRes.refresh);
        }
      }

      if (!isAdmin) {
        await login(email.trim(), password);
        navigate('/', { replace: true });
      } else {
        setMode('login');
        setEmail('');
        setPassword('');
        setFullName('');
      }
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: Record<string, unknown> } })
        ?.response?.data;
      if (detail && typeof detail === 'object') {
        const firstKey = Object.keys(detail)[0];
        const val = firstKey ? detail[firstKey] : null;
        if (Array.isArray(val) && typeof val[0] === 'string') {
          setError(`${firstKey}: ${val[0]}`);
        } else if (typeof detail.detail === 'string') {
          setError(detail.detail);
        } else {
          setError('Authentication request failed.');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Request failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-xl">
        <h1 className="text-xl font-semibold">
          {mode === 'login'
            ? 'Sign in to StockPilot'
            : isAdmin
              ? `Invite member to Org #${user?.organization}`
              : 'Create account'}
        </h1>

        <div className="mt-4 flex gap-2 rounded-lg bg-slate-800 p-1 text-sm">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 rounded-md py-1.5 ${
              mode === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-300'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 rounded-md py-1.5 ${
              mode === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-300'
            }`}
          >
            {isAdmin ? 'Add Member' : 'Sign Up'}
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-950/60 p-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <div>
              <label className="block text-xs text-slate-400">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          {mode === 'register' && isAdmin && (
            <>
              <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                Organization: <span className="font-semibold">#{user?.organization}</span> (locked)
              </div>
              <div>
                <label className="block text-xs text-slate-400">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as TenantRole)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                >
                  {TENANT_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {mode === 'register' && !isAdmin && (
            <>
              <div className="flex gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={joinMode === 'create'}
                    onChange={() => setJoinMode('create')}
                  />
                  New organization
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={joinMode === 'slug'}
                    onChange={() => setJoinMode('slug')}
                  />
                  Join existing slug
                </label>
              </div>

              {joinMode === 'create' ? (
                <div>
                  <label className="block text-xs text-slate-400">Organization Name</label>
                  <input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-slate-400">Organization Slug</label>
                  <input
                    type="text"
                    required
                    value={organizationSlug}
                    onChange={(e) => setOrganizationSlug(e.target.value)}
                    placeholder="acme-warehouse"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : isAdmin
                  ? 'Create Member'
                  : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}