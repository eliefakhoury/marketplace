import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Download, Plus, Trash2, Pencil, Loader2, BookOpenCheck, ReceiptText, Search, Printer, Paperclip, X, ShieldCheck } from 'lucide-react';
import {
  DateRangeBar, presetRange, fmtXof, downloadCsv,
  EXPENSE_CATEGORY_LABELS, PAYMENT_TYPE_LABELS, uploadReceiptImage,
  type RangePreset, type DateRange,
} from './DealerFinanceShared';

interface AuditEntry {
  id: number; actorName: string | null; action: string; entity: string; entityId: number | null;
  details: string; createdAt: string;
}

interface Expense {
  id: number; category: string; label: string; amount: number; date: string; note: string | null; receiptUrl: string | null;
}
interface Sale {
  id: number; title: string; model: string; vehicleType: string; price: number; askingPrice: number; soldPrice: number | null; soldAt: string | null;
}
interface Invoice {
  id: number; date: string; type: string; reference: string | null; provider: string | null;
  currency: string; vatRate: number; net: number; taxAmount: number; gross: number;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  created: 'Création', updated: 'Modification', deleted: 'Suppression', sold: 'Vente',
};
const AUDIT_ACTION_STYLES: Record<string, string> = {
  created: 'bg-green-100 text-green-700', updated: 'bg-amber-100 text-amber-700',
  deleted: 'bg-red-100 text-red-700', sold: 'bg-blue-100 text-blue-700',
};

const emptyForm = { category: 'vehicles', label: '', amount: '', date: new Date().toISOString().slice(0, 10), note: '', receiptUrl: '' };

export default function AccountsPanel({ dealerId }: { dealerId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [preset, setPreset] = useState<RangePreset>('month');
  const [range, setRange] = useState<DateRange>(() => presetRange('month'));
  const [tab, setTab] = useState<'sales' | 'expenses' | 'invoices' | 'audit'>('sales');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const qs = `?startDate=${range.start}&endDate=${range.end}`;

  const { data: expenses = [], isLoading: expLoading } = useQuery<Expense[]>({
    queryKey: ['dealer-expenses', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/expenses${qs}`),
    enabled: !!dealerId,
  });
  const { data: sales = [], isLoading: salesLoading } = useQuery<Sale[]>({
    queryKey: ['dealer-sales', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/sales${qs}`),
    enabled: !!dealerId,
  });
  const { data: invoiceData, isLoading: invLoading } = useQuery<{ vatRate: number; invoices: Invoice[] }>({
    queryKey: ['dealer-invoices', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/invoices${qs}`),
    enabled: !!dealerId,
  });
  const invoices = invoiceData?.invoices ?? [];
  const { data: audit = [], isLoading: auditLoading } = useQuery<AuditEntry[]>({
    queryKey: ['dealer-audit', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/audit${qs}`),
    enabled: !!dealerId && tab === 'audit',
  });

  // ── Expense add/edit form ──
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(emptyForm); };

  const saveExpense = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({ ...form, amount: Number(form.amount), receiptUrl: form.receiptUrl || null });
      return editingId != null
        ? customFetch(`/api/dealers/${dealerId}/accounting/expenses/${editingId}`, { method: 'PATCH', body })
        : customFetch(`/api/dealers/${dealerId}/accounting/expenses`, { method: 'POST', body });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealer-expenses', dealerId] });
      toast({ title: editingId != null ? 'Dépense modifiée ✓' : 'Dépense enregistrée ✓' });
      closeForm();
    },
    onError: () => toast({ title: 'Erreur lors de l\u2019enregistrement', variant: 'destructive' }),
  });

  const deleteExpense = useMutation({
    mutationFn: (id: number) => customFetch(`/api/dealers/${dealerId}/accounting/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['dealer-expenses', dealerId] }); toast({ title: 'Dépense supprimée ✓' }); },
    onError: () => toast({ title: 'Erreur lors de la suppression', variant: 'destructive' }),
  });

  const startEdit = (e: Expense) => {
    setForm({ category: e.category, label: e.label, amount: String(e.amount), date: e.date, note: e.note ?? '', receiptUrl: e.receiptUrl ?? '' });
    setEditingId(e.id);
    setShowForm(true);
  };

  // ── Filters ──
  const q = search.trim().toLowerCase();
  const filteredExpenses = useMemo(() => expenses.filter(e =>
    (catFilter === 'all' || e.category === catFilter) &&
    (!q || e.label.toLowerCase().includes(q) || (e.note ?? '').toLowerCase().includes(q))
  ), [expenses, catFilter, q]);
  const filteredSales = useMemo(() => sales.filter(sl =>
    !q || sl.title.toLowerCase().includes(q) || sl.model.toLowerCase().includes(q)
  ), [sales, q]);
  const filteredInvoices = useMemo(() => invoices.filter(i =>
    !q || (PAYMENT_TYPE_LABELS[i.type] ?? i.type).toLowerCase().includes(q) || (i.reference ?? '').toLowerCase().includes(q)
  ), [invoices, q]);

  const filteredAudit = useMemo(() => audit.filter(a =>
    !q || a.details.toLowerCase().includes(q) || (a.actorName ?? '').toLowerCase().includes(q)
  ), [audit, q]);

  // ── Totals ──
  const totalSales    = useMemo(() => sales.reduce((a, sl) => a + sl.price, 0), [sales]);
  const totalExpenses = useMemo(() => expenses.reduce((a, e) => a + e.amount, 0), [expenses]);
  const totalInvoices = useMemo(() => invoices.reduce((a, i) => a + i.gross, 0), [invoices]);
  const netBalance = totalSales - totalExpenses - totalInvoices;

  const byCategory = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of expenses) m[e.category] = (m[e.category] ?? 0) + e.amount;
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const exportCsv = () => {
    if (tab === 'sales') {
      downloadCsv(`ventes-${range.start}-${range.end}.csv`,
        ['Date', 'Véhicule', 'Modèle', 'Prix (XOF)'],
        filteredSales.map(sl => [sl.soldAt ? String(sl.soldAt).slice(0, 10) : '', sl.title, sl.model, sl.price]));
    } else if (tab === 'expenses') {
      downloadCsv(`depenses-${range.start}-${range.end}.csv`,
        ['Date', 'Catégorie', 'Libellé', 'Montant (XOF)', 'Note'],
        filteredExpenses.map(e => [e.date, EXPENSE_CATEGORY_LABELS[e.category] ?? e.category, e.label, e.amount, e.note]));
    } else if (tab === 'audit') {
      downloadCsv(`journal-${range.start}-${range.end}.csv`,
        ['Date et heure', 'Par', 'Action', 'Détails'],
        filteredAudit.map(a => [new Date(a.createdAt).toLocaleString('fr-FR'), a.actorName, AUDIT_ACTION_LABELS[a.action] ?? a.action, a.details]));
    } else {
      downloadCsv(`factures-${range.start}-${range.end}.csv`,
        ['Date', 'Type', 'Référence', 'Fournisseur', 'Net (XOF)', `TVA ${invoiceData?.vatRate ?? 18}% (XOF)`, 'Brut (XOF)'],
        filteredInvoices.map(i => [String(i.date).slice(0, 10), PAYMENT_TYPE_LABELS[i.type] ?? i.type, i.reference, i.provider, i.net, i.taxAmount, i.gross]));
    }
  };

  const loading = tab === 'sales' ? salesLoading : tab === 'expenses' ? expLoading : tab === 'audit' ? auditLoading : invLoading;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2"><BookOpenCheck className="w-5 h-5 text-accent" />Comptes</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Registre opérationnel : ventes de véhicules, dépenses manuelles et factures automatiques de la plateforme.</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4 mr-2" />Imprimer
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={loading}>
            <Download className="w-4 h-4 mr-2" />Télécharger CSV
          </Button>
        </div>
      </div>

      <DateRangeBar preset={preset} range={range} onChange={(p, r) => { setPreset(p); setRange(r); }} />

      {/* Totals strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded-xl p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Ventes (période)</p>
          <p className="text-lg font-bold mt-0.5 text-green-600">{fmtXof(totalSales)}</p>
          <p className="text-[11px] text-muted-foreground">{sales.length} véhicule{sales.length > 1 ? 's' : ''}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Dépenses (période)</p>
          <p className="text-lg font-bold mt-0.5">{fmtXof(totalExpenses)}</p>
          <p className="text-[11px] text-muted-foreground">{expenses.length} entrée{expenses.length > 1 ? 's' : ''}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-3.5">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Achats plateforme (brut)</p>
          <p className="text-lg font-bold mt-0.5">{fmtXof(totalInvoices)}</p>
          <p className="text-[11px] text-muted-foreground">{invoices.length} facture{invoices.length > 1 ? 's' : ''}</p>
        </div>
        <div className={`rounded-xl p-3.5 border ${netBalance >= 0 ? 'bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-900' : 'bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-900'}`}>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Solde net</p>
          <p className={`text-lg font-bold mt-0.5 ${netBalance >= 0 ? 'text-green-600' : 'text-red-600'}`}>{netBalance >= 0 ? '+' : ''}{fmtXof(netBalance)}</p>
          <p className="text-[11px] text-muted-foreground">Ventes − dépenses − achats</p>
        </div>
      </div>

      {/* Category breakdown chips */}
      {byCategory.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {byCategory.map(([cat, amt]) => (
            <span key={cat} className="inline-flex items-center gap-1.5 bg-muted rounded-full px-3 py-1 text-xs">
              <span className="font-medium">{EXPENSE_CATEGORY_LABELS[cat] ?? cat}</span>
              <span className="text-muted-foreground">{fmtXof(amt)}</span>
            </span>
          ))}
        </div>
      )}

      {/* Tabs + search */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border">
        <div className="flex gap-1.5">
          {([['sales', 'Ventes'], ['expenses', 'Dépenses'], ['invoices', 'Factures automatiques'], ['audit', 'Journal']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)}
              className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${
                tab === id ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}>
              {label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto mb-1.5 print:hidden">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher…"
            className="pl-8 pr-3 py-1.5 text-xs border border-border rounded-lg bg-background w-44" />
        </div>
      </div>

      {tab === 'sales' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Véhicule</th>
                <th className="px-4 py-2.5">Modèle</th><th className="px-4 py-2.5 text-right">Prix</th>
              </tr>
            </thead>
            <tbody>
              {salesLoading ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
              ) : filteredSales.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">Aucune vente sur cette période. Les véhicules marqués « vendus » apparaissent ici.</td></tr>
              ) : filteredSales.map(sl => (
                <tr key={sl.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-2.5 whitespace-nowrap">{sl.soldAt ? String(sl.soldAt).slice(0, 10) : '—'}</td>
                  <td className="px-4 py-2.5">{sl.title}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{sl.model}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    {sl.soldPrice != null && sl.soldPrice !== sl.askingPrice && (
                      <span className="block text-[11px] text-muted-foreground line-through">{fmtXof(sl.askingPrice)}</span>
                    )}
                    <span className="font-semibold text-green-600">{fmtXof(sl.price)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {!showForm && (
              <Button size="sm" onClick={() => setShowForm(true)}><Plus className="w-4 h-4 mr-2" />Ajouter une dépense</Button>
            )}
            <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
              className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-background ml-auto">
              <option value="all">Toutes les catégories</option>
              {Object.entries(EXPENSE_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          {showForm && (
            <form
              className="bg-card border border-border rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              onSubmit={e => { e.preventDefault(); if (!form.label.trim() || !Number(form.amount)) return; saveExpense.mutate(); }}
            >
              <div className="lg:col-span-3 text-sm font-semibold">{editingId != null ? 'Modifier la dépense' : 'Nouvelle dépense'}</div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Catégorie</label>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  {Object.entries(EXPENSE_CATEGORY_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Libellé *</label>
                <Input value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="Ex : peinture Corolla" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Montant (FCFA) *</label>
                <Input type="number" min={1} value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Date</label>
                <Input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="mt-1" />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground">Note (facultatif)</label>
                <Input value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Détail, fournisseur, n° de reçu…" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Reçu / justificatif (photo)</label>
                <div className="flex items-center gap-2 mt-1">
                  {form.receiptUrl ? (
                    <>
                      <a href={form.receiptUrl} target="_blank" rel="noreferrer">
                        <img src={form.receiptUrl} alt="Reçu" className="w-10 h-10 rounded-lg object-cover border border-border" />
                      </a>
                      <button type="button" onClick={() => setForm(f => ({ ...f, receiptUrl: '' }))}
                        className="text-muted-foreground hover:text-destructive p-1" aria-label="Retirer le reçu">
                        <X className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <label className="inline-flex items-center gap-1.5 text-xs border border-border rounded-lg px-3 py-2 cursor-pointer hover:bg-muted transition-colors">
                      {uploadingReceipt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                      {uploadingReceipt ? 'Envoi…' : 'Joindre une photo'}
                      <input type="file" accept="image/*" className="hidden" disabled={uploadingReceipt}
                        onChange={async ev => {
                          const file = ev.target.files?.[0];
                          ev.target.value = '';
                          if (!file) return;
                          setUploadingReceipt(true);
                          try {
                            const url = await uploadReceiptImage(file);
                            setForm(f => ({ ...f, receiptUrl: url }));
                          } catch { toast({ title: 'Échec de l\u2019envoi du reçu', variant: 'destructive' }); }
                          setUploadingReceipt(false);
                        }} />
                    </label>
                  )}
                </div>
              </div>
              <div className="flex gap-2 lg:col-span-3">
                <Button type="submit" size="sm" disabled={saveExpense.isPending || !form.label.trim() || !Number(form.amount)}>
                  {saveExpense.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId != null ? 'Mettre à jour' : 'Enregistrer'}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={closeForm}>Annuler</Button>
              </div>
            </form>
          )}

          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Catégorie</th>
                  <th className="px-4 py-2.5">Libellé</th><th className="px-4 py-2.5 text-right">Montant</th>
                  <th className="px-4 py-2.5 w-16 print:hidden"></th>
                </tr>
              </thead>
              <tbody>
                {expLoading ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
                ) : filteredExpenses.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Aucune dépense sur cette période.</td></tr>
                ) : filteredExpenses.map(e => (
                  <tr key={e.id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-2.5 whitespace-nowrap">{e.date}</td>
                    <td className="px-4 py-2.5"><span className="bg-muted rounded-full px-2 py-0.5 text-xs font-medium">{EXPENSE_CATEGORY_LABELS[e.category] ?? e.category}</span></td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        {e.receiptUrl && (
                          <a href={e.receiptUrl} target="_blank" rel="noreferrer" title="Voir le reçu" className="flex-shrink-0">
                            <img src={e.receiptUrl} alt="Reçu" className="w-8 h-8 rounded object-cover border border-border" />
                          </a>
                        )}
                        <span>{e.label}{e.note && <span className="block text-xs text-muted-foreground">{e.note}</span>}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{fmtXof(e.amount)}</td>
                    <td className="px-2 py-2.5 print:hidden whitespace-nowrap">
                      <button onClick={() => startEdit(e)} className="text-muted-foreground hover:text-foreground p-1" aria-label="Modifier">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => { if (confirm('Supprimer cette dépense ?')) deleteExpense.mutate(e.id); }}
                        className="text-muted-foreground hover:text-destructive p-1" aria-label="Supprimer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/60 border border-border rounded-lg px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" />
            <span>Journal inviolable : chaque création, modification, suppression et vente est enregistrée automatiquement avec l'auteur, la date et l'heure. Ces entrées ne peuvent être ni modifiées ni supprimées.</span>
          </div>
          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 whitespace-nowrap">Date et heure</th>
                  <th className="px-4 py-2.5">Par</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Détails</th>
                </tr>
              </thead>
              <tbody>
                {auditLoading ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
                ) : filteredAudit.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">Aucune activité sur cette période.</td></tr>
                ) : filteredAudit.map(a => (
                  <tr key={a.id} className="border-b border-border/50 last:border-0 align-top">
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      {new Date(a.createdAt).toLocaleDateString('fr-FR')}
                      <span className="block text-[11px]">{new Date(a.createdAt).toLocaleTimeString('fr-FR')}</span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">{a.actorName ?? '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-block text-[11px] font-semibold rounded-full px-2 py-0.5 ${AUDIT_ACTION_STYLES[a.action] ?? 'bg-muted text-foreground'}`}>
                        {AUDIT_ACTION_LABELS[a.action] ?? a.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'invoices' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <div className="px-4 pt-3 pb-1 flex items-center gap-2 text-xs text-muted-foreground">
            <ReceiptText className="w-3.5 h-3.5" />Entrées automatiques issues de vos achats plateforme (boosts, publications…). TVA {invoiceData?.vatRate ?? 18}% calculée par le système.
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5">Référence</th>
                <th className="px-4 py-2.5 text-right">Net</th><th className="px-4 py-2.5 text-right">TVA</th><th className="px-4 py-2.5 text-right">Brut</th>
              </tr>
            </thead>
            <tbody>
              {invLoading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
              ) : filteredInvoices.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Aucune facture sur cette période.</td></tr>
              ) : filteredInvoices.map(i => (
                <tr key={i.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-2.5 whitespace-nowrap">{String(i.date).slice(0, 10)}</td>
                  <td className="px-4 py-2.5">{PAYMENT_TYPE_LABELS[i.type] ?? i.type}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{i.reference ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">{fmtXof(i.net)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">{fmtXof(i.taxAmount)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{fmtXof(i.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
