import { useCallback, useEffect, useState } from 'react';
import { usersApi, type DeactivationRequestItem } from '../api/endpoints';
import type { TenantRole, UserProfile } from '../api/types';
import { useAuth } from '../auth/AuthContext';

const ROLE_OPTIONS: { value: TenantRole; label: string }[] = [
  { value: 'AUDITOR', label: 'Auditor' },
  { value: 'WAREHOUSE_MANAGER', label: 'Warehouse Manager' },
  { value: 'SALES_OPERATOR', label: 'Sales Operator' },
  { value: 'ORG_ADMIN', label: 'Organization Admin' },
];

export function OrganizationPage() {
  const { user } = useAuth();
  const userObj = (user ?? {}) as Record<string, unknown>;

  const isAdmin = user?.role === 'ORG_ADMIN' || user?.role === 'PLATFORM_ADMIN';
  const isWarehouseManager = user?.role === 'WAREHOUSE_MANAGER';
  const canViewDirectory = isAdmin || isWarehouseManager;

  const [members, setMembers] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<DeactivationRequestItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<TenantRole>('AUDITOR');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoadingMembers(true);
    setListError(null);
    try {
      if (canViewDirectory) {
        const data = await usersApi.list();
        setMembers(data.results);
      } else {
        setMembers([]);
      }

      if (isAdmin) {
        const pending = await usersApi.listDeactivationRequests();
        setRequests(pending.filter((r) => r.status === 'PENDING'));
      } else {
        setRequests([]);
      }
    } catch {
      setListError('Failed to load workspace directory.');
    } finally {
      setLoadingMembers(false);
    }
  }, [user, canViewDirectory, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || user?.organization == null) return;

    setFormError(null);
    setFormSuccess(null);
    setSubmitting(true);
    try {
      const created = await usersApi.create({
        email: email.trim(),
        password,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        organization: user.organization,
        role,
        is_active: true,
      });
      setFormSuccess(`Created ${created.email} as ${created.role ?? role}.`);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPassword('');
      setRole('AUDITOR');
      await loadData();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
      setFormError(typeof data?.detail === 'string' ? data.detail : 'Could not create member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (memberId: number | string, nextRole: TenantRole) => {
    if (!isAdmin) return;
    setBusyId(memberId);
    setListError(null);
    try {
      await usersApi.update(memberId, { role: nextRole });
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role: nextRole } : m)));
    } catch {
      setListError('Failed to update role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (member: UserProfile) => {
    if (!isAdmin) return;
    const nextActive = !(member.is_active ?? true);
    setBusyId(member.id);
    setListError(null);
    try {
      await usersApi.update(member.id, { is_active: nextActive });
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, is_active: nextActive } : m))
      );
    } catch {
      setListError('Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAccount = async (member: UserProfile) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(
      `Permanently delete ${member.email}? This cannot be undone.`
    );
    if (!confirmed) return;

    setBusyId(member.id);
    setListError(null);
    setFormSuccess(null);
    try {
      await usersApi.delete(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setFormSuccess(`Deleted ${member.email}.`);
    } catch {
      setListError('Failed to delete account.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestDeactivateSalesOperator = async (member: UserProfile) => {
    if (!isWarehouseManager || member.role !== 'SALES_OPERATOR') return;
    setBusyId(member.id);
    setListError(null);
    setFormSuccess(null);
    try {
      await usersApi.requestDeactivate(member.id, 'Warehouse manager requested deactivation');
      setFormSuccess(`Deactivation request sent to admin for ${member.email}.`);
    } catch {
      setListError('Could not submit deactivation request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprovalDecision = async (reqId: number | string, approve: boolean) => {
    if (!isAdmin) return;
    setBusyId(reqId);
    setListError(null);
    setFormSuccess(null);
    try {
      if (approve) {
        await usersApi.approveDeactivationRequest(reqId);
        setFormSuccess('Deactivation approved.');
      } else {
        await usersApi.rejectDeactivationRequest(reqId);
        setFormSuccess('Deactivation request rejected.');
      }
      await loadData();
    } catch {
      setListError('Failed to process approval request.');
    } finally {
      setBusyId(null);
    }
  };

  const visibleMembers = isAdmin
    ? members
    : isWarehouseManager
      ? members.filter(
          (m) =>
            m.role === 'ORG_ADMIN' ||
            m.role === 'PLATFORM_ADMIN' ||
            m.role === 'SALES_OPERATOR'
        )
      : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Organization &amp; Team</h1>
        <p className="text-sm text-slate-500">
          Active workspace details, role assignments, and member provisioning.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">User Name</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {String(userObj.full_name ?? userObj.name ?? userObj.email ?? '—')}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Email</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {String(userObj.email ?? '—')}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Organization</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {String(userObj.organization_name ?? userObj.organization ?? '—')}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Role</p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {String(userObj.role ?? 'Member')}
            </p>
          </div>
        </div>
      </div>

      {formSuccess && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {formSuccess}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleCreateMember}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Add Team Member</h2>
            <span className="rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              Org: {String(userObj.organization_name ?? `#${user?.organization}`)} (locked)
            </span>
          </div>
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              placeholder="First name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Last name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as TenantRole)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Creating...' : 'Create Member'}
          </button>
        </form>
      )}

      {isAdmin && requests.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Pending Deactivation Approvals
          </h2>
          <div className="space-y-2">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900">{req.target_email}</span>{' '}
                  <span className="text-slate-500">
                    requested by {req.requested_by_email} (SALES_OPERATOR)
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleApprovalDecision(req.id, true)}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                  >
                    Approve Deactivate
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleApprovalDecision(req.id, false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!canViewDirectory ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Member directory access is restricted to administrators.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              {isAdmin ? 'Members' : 'Admins & Sales Operators'}
            </h2>
          </div>

          {listError && (
            <div className="border-b border-red-200 bg-red-50 px-6 py-2 text-sm text-red-700">
              {listError}
            </div>
          )}

          {loadingMembers ? (
            <div className="p-6 text-sm text-slate-500">Loading...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Email</th>
                    <th className="px-6 py-3">Name</th>
                    <th className="px-6 py-3">Role</th>
                    <th className="px-6 py-3">Status</th>
                    {(isAdmin || isWarehouseManager) && (
                      <th className="px-6 py-3 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleMembers.map((member) => {
                    const active = member.is_active ?? true;
                    const isSelf = String(member.id) === String(user?.id);
                    const rowBusy = busyId === member.id;
                    const displayName =
                      member.full_name ||
                      [member.first_name, member.last_name].filter(Boolean).join(' ') ||
                      '—';

                    return (
                      <tr key={member.id}>
                        <td className="px-6 py-3 font-medium text-slate-900">{member.email}</td>
                        <td className="px-6 py-3 text-slate-600">{displayName}</td>
                        <td className="px-6 py-3">
                          {isAdmin && member.role !== 'PLATFORM_ADMIN' ? (
                            <select
                              disabled={rowBusy || isSelf}
                              value={(member.role as TenantRole) || 'AUDITOR'}
                              onChange={(e) =>
                                void handleRoleChange(member.id, e.target.value as TenantRole)
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {member.role}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3">
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${
                              active
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="px-6 py-3 text-right space-x-2">
                            <button
                              type="button"
                              disabled={rowBusy || isSelf}
                              onClick={() => void handleToggleActive(member)}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                            >
                              {active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              disabled={rowBusy || isSelf}
                              onClick={() => void handleDeleteAccount(member)}
                              className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-40"
                            >
                              Delete
                            </button>
                          </td>
                        )}
                        {isWarehouseManager && (
                          <td className="px-6 py-3 text-right">
                            {member.role === 'SALES_OPERATOR' && active ? (
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => void handleRequestDeactivateSalesOperator(member)}
                                className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                              >
                                Request Deactivate
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}