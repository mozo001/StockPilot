import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { catalogApi } from '../api/endpoints';
import type { Supplier } from '../api/types';

function formatApiError(err: unknown): string {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (!data) return (err as Error)?.message || 'Could not save supplier. Verify fields and organization permissions.';
  if (typeof data === 'string') return data;
  if (typeof data === 'object') {
    const entries = Object.entries(data as Record<string, unknown>).map(([k, v]) => {
      const msg = Array.isArray(v) ? v.join(', ') : String(v);
      return k === 'detail' || k === 'non_field_errors' ? msg : `${k}: ${msg}`;
    });
    if (entries.length > 0) return entries.join(' | ');
  }
  return 'Could not save supplier. Verify fields and organization permissions.';
}

export function SuppliersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () => catalogApi.listSuppliers({ search: search.trim() || undefined }),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsedOrg = Number(organizationId);
      const payload = {
        name: name.trim(),
        email: contactEmail.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        is_active: true,
        ...(parsedOrg > 0 ? { organization: parsedOrg } : {}),
      } as unknown as Partial<Supplier>;
      return catalogApi.createSupplier(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setName(''); setContactEmail(''); setPhone(''); setAddress('');
      setFormError(null); setIsModalOpen(false);
    },
    onError: (err: unknown) => setFormError(formatApiError(err)),
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setFormError('Supplier Name is required.'); return; }
    setFormError(null); createMutation.mutate();
  };

  const suppliers: Supplier[] = Array.isArray(data) ? data : (data?.results ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Suppliers</h1>
          <p className="text-sm text-slate-500">Manage vendor contacts, procurement sources, and active suppliers.</p>
        </div>
        <button type="button" onClick={() => { setFormError(null); setIsModalOpen(true); }} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">+ New Supplier</button>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <input type="search" placeholder="Search suppliers by name or email..." value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </div>
      {isLoading && <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading suppliers...</div>}
      {isError && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{formatApiError(error)}</div>}
      {!isLoading && !isError && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {suppliers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No suppliers found. Add a supplier to get started.</div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-slate-600"><tr><th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">Email</th><th className="px-4 py-3 font-medium">Phone</th><th className="px-4 py-3 font-medium">Address</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s: Supplier, idx: number) => {
                  const raw = s as unknown as Record<string, unknown>;
                  return (
                    <tr key={String(raw.id ?? idx)}>
                      <td className="px-4 py-3 font-medium text-slate-900">{String(raw.name ?? '—')}</td>
                      <td className="px-4 py-3 text-slate-600">{String(raw.email ?? raw.contact_email ?? '—')}</td>
                      <td className="px-4 py-3 text-slate-600">{String(raw.phone ?? '—')}</td>
                      <td className="px-4 py-3 text-slate-600">{String(raw.address ?? '—')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">Create Supplier</h2>
            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div><label className="block text-sm font-medium text-slate-700">Supplier Name *</label><input type="text" value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              <div><label className="block text-sm font-medium text-slate-700">Organization ID</label><input type="number" min={1} placeholder="e.g. 1" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-sm font-medium text-slate-700">Email</label><input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
                <div><label className="block text-sm font-medium text-slate-700">Phone</label><input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              </div>
              <div><label className="block text-sm font-medium text-slate-700">Address</label><input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
              {formError && <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 break-words">{formError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={createMutation.isPending} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{createMutation.isPending ? 'Creating...' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
