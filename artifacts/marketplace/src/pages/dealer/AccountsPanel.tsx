import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import SignaturePad from './SignaturePad';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import DocTemplatesEditor from './DocTemplatesEditor';
import { DocTemplate, TplStruct, parseTpl, DEFAULT_STRUCT, composeStruct } from './docTemplates';
import { Download, Plus, Trash2, Pencil, Loader2, BookOpenCheck, ReceiptText, Search, Printer, Paperclip, X, ShieldCheck, FileText, CheckCircle2, Clock, AlertTriangle, MessageCircle } from 'lucide-react';
import {
  DateRangeBar, presetRange, fmtXof, downloadCsv,
  EXPENSE_CATEGORY_LABELS, PAYMENT_TYPE_LABELS, uploadReceiptImage,
  type RangePreset, type DateRange,
} from './DealerFinanceShared';

interface DealerInvoice {
  id: number; number: string; customerName: string; customerPhone: string | null; label: string;
  amount: number; issueDate: string; dueDate: string; status: 'pending' | 'paid'; paidAt: string | null; note: string | null; direction: 'issued' | 'received'; attachmentUrl: string | null;
}

interface AuditEntry {
  id: number; actorName: string | null; action: string; entity: string; entityId: number | null;
  details: string; createdAt: string;
}

interface Expense {
  invoiceId?: number | null;
  id: number; category: string; label: string; amount: number; date: string; note: string | null; receiptUrl: string | null;
  stockId: number | null;
}
interface Sale {
  id: number; title: string; model: string; vehicleType: string; price: number; askingPrice: number; soldPrice: number | null; soldAt: string | null;
  source: 'listing' | 'manual'; buyerName: string | null; note: string | null;
  buyerIdType?: string | null; buyerIdNumber?: string | null;
  conditionsText?: string | null; warrantyText?: string | null;
  amountTaxMode?: 'ttc' | 'ht' | null;
  edited?: boolean; editedBy?: string | null; editedAt?: string | null;
  cancelledAt?: string | null; cancelledByName?: string | null; cancelReason?: string | null;
  sigStatus?: string; sigDocKind?: string; sigBuyerName?: string | null; sigCreatedAt?: string; sigSignedAt?: string | null;
  consignmentStockId?: number; consignmentClient?: string | null; consignmentCommission?: number | null; consignmentDeclaredPrice?: number | null; consignmentFeeBalance?: number | null; consignmentSettledAt?: string | null;
}
interface Invoice {
  id: number; date: string; type: string; reference: string | null; provider: string | null;
  currency: string; vatRate: number; net: number; taxAmount: number; gross: number;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  created: 'Création', updated: 'Modification', deleted: 'Suppression', cancelled: 'Annulation', sold: 'Vente', collected: 'Encaissement', paid: 'Paiement',
};
const AUDIT_ACTION_STYLES: Record<string, string> = {
  created: 'bg-green-100 text-green-700', updated: 'bg-amber-100 text-amber-700',
  deleted: 'bg-red-100 text-red-700', cancelled: 'bg-red-100 text-red-700', sold: 'bg-blue-100 text-blue-700', collected: 'bg-emerald-100 text-emerald-700', paid: 'bg-emerald-100 text-emerald-700',
};

const emptyForm = { category: 'vehicles', label: '', amount: '', date: new Date().toISOString().slice(0, 10), note: '', receiptUrl: '', stockId: '' };

const emptyInvForm = () => {
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  return { customerName: '', customerPhone: '', label: '', amount: '', issueDate: today, dueDate: due, note: '' };
};

export default function AccountsPanel({ dealerId, focusStockId }: { dealerId: number; focusStockId?: number | null }) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [preset, setPreset] = useState<RangePreset>('month');
  const [range, setRange] = useState<DateRange>(() => presetRange('month'));
  const [tab, setTab] = useState<'sales' | 'expenses' | 'invoices' | 'billing' | 'documents' | 'audit'>('sales');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const qs = `?startDate=${range.start}&endDate=${range.end}`;

  const { data: expenses = [], isLoading: expLoading } = useQuery<Expense[]>({
    queryKey: ['dealer-expenses', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/expenses${qs}`),
    enabled: !!dealerId,
  });
  const { data: salesRes, isLoading: salesLoading } = useQuery<{ sales: Sale[]; vatRate: number }>({
    queryKey: ['dealer-sales', dealerId, range.start, range.end],
    refetchInterval: 20000, // keeps « signature en attente » → « signée » fresh
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/sales${qs}`),
    enabled: !!dealerId,
  });
  const sales = salesRes?.sales ?? [];
  const dealerVatRate = salesRes?.vatRate ?? 18;
  const [vatEditing, setVatEditing] = useState(false);
  const [vatDraft, setVatDraft] = useState('');
  const saveVatRate = async () => {
    const r = Number(vatDraft);
    if (!Number.isInteger(r) || r < 0 || r > 50) { toast({ title: 'Taux de TVA invalide (0–50)', variant: 'destructive' }); return; }
    try {
      await customFetch(`/api/dealers/${dealerId}/accounting/settings`, { method: 'PUT', body: JSON.stringify({ vatRate: r }) });
      setVatEditing(false);
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
    } catch { toast({ title: 'Échec de la mise à jour du taux de TVA', variant: 'destructive' }); }
  };
  // TTC/HT/TVA split: HT-mode direct sales are grossed up; everything else is treated as TTC.
  const vatTotals = useMemo(() => {
    const r = dealerVatRate / 100;
    let ttc = 0, ht = 0;
    for (const sl of sales) {
      if (sl.cancelledAt) continue; // annulée: reste affichée barrée mais hors totaux
      // Dépôt-vente : seule la commission de la concession est un revenu taxable du vendeur
      const base = sl.consignmentStockId != null && sl.consignmentCommission != null
        ? Math.max(0, sl.price - Math.max(0, (sl.consignmentDeclaredPrice ?? sl.price) - sl.consignmentCommission))
        : sl.price;
      if (sl.amountTaxMode === 'ht') { ht += base; ttc += Math.round(base * (1 + r)); }
      else { ttc += base; ht += r > 0 ? Math.round(base / (1 + r)) : base; }
    }
    return { ttc, ht, tva: ttc - ht };
  }, [sales, dealerVatRate]);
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
  const { data: billing = [], isLoading: billLoading, refetch: refetchBilling } = useQuery<DealerInvoice[]>({
    queryKey: ['dealer-billing', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/invoicing${qs}`),
    enabled: !!dealerId,
  });

  // ── Expense add/edit form ──
  const [form, setForm] = useState(emptyForm);
  interface StockOption { id: number; plate: string | null; make: string | null; model: string | null; year: number | null; color: string | null; mileage: number | null; status: string; ownership?: 'dealer' | 'client'; clientName?: string | null; commissionPercent?: number | null; listingId?: number | null; }
  const { data: stockOptions = [] } = useQuery<StockOption[]>({
    queryKey: ['dealer-stock-options', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/stock/options`),
    enabled: tab === 'expenses' || tab === 'sales',
    staleTime: 60_000,
  });
  const stockLabel = (o: StockOption) => [o.plate, [o.make, o.model].filter(Boolean).join(' '), o.year ?? ''].filter(Boolean).join(' — ');
  const stockById = useMemo(() => new Map(stockOptions.map(o => [o.id, o])), [stockOptions]);

  // ── Sale document templates (shared model; editor lives in DocTemplatesEditor) ──
  const { data: docTemplates = [] } = useQuery<DocTemplate[]>({
    queryKey: ['dealer-doc-templates', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/doc-templates`),
    enabled: tab === 'documents' || tab === 'sales',
    staleTime: 60_000,
  });
  const structOf = (kind: 'invoice' | 'consent'): TplStruct | null => {
    const tpl = docTemplates.find(t => t.kind === kind);
    if (tpl?.isCustom) return parseTpl(tpl.body); // null → legacy raw text
    return DEFAULT_STRUCT[kind];
  };

  // ── Per-sale document generation dialog ──
  const [docSale, setDocSale] = useState<Sale | null>(null);
  const [docForm, setDocForm] = useState({ buyer: '', buyerPhone: '', buyerIdType: '', buyerIdNumber: '', price: '', conditions: '', genInvoice: true, genConsent: true, recordInvoice: true, signMode: 'print' as 'print' | 'whatsapp' | 'inapp' });
  // Electronic signatures drawn in the dialog (data-URL PNGs), embedded in the printed/archived documents
  const [signatures, setSignatures] = useState<{ vendeur: string | null; acheteur: string | null }>({ vendeur: null, acheteur: null });
  // Remote WhatsApp signing: token of the pending request; polled until the buyer signs
  const [waSign, setWaSign] = useState<{ token: string; signature: string | null; content: string | null; docKind: 'invoice' | 'consent' } | null>(null);
  const [waCreating, setWaCreating] = useState(false);
  // In-app sending safety: the accounts person re-types the phone number, and the
  // matched account's name is shown so it can be compared with the buyer's ID.
  const [confirmPhone, setConfirmPhone] = useState('');
  const waToastShown = useRef(false);
  const { data: waStatus } = useQuery<{ status: string; signature: string | null; content?: string | null }>({
    queryKey: ['wa-sign', dealerId, waSign?.token],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/signature-requests/${waSign!.token}`),
    enabled: !!waSign && !waSign.signature && docSale != null,
    refetchInterval: (q) => (q.state.data?.status === 'signed' ? false : 4000),
  });
  useEffect(() => {
    if (waStatus?.status === 'signed' && waStatus.signature && !waToastShown.current) {
      waToastShown.current = true;
      // The remote signature stays bound to the exact snapshot the buyer signed —
      // it is never mixed into the editable pad state.
      setWaSign(w => (w ? { ...w, signature: waStatus.signature, content: waStatus.content ?? w.content } : w));
      qc.invalidateQueries({ queryKey: ['wa-sign-list', dealerId] });
      toast({ title: 'Signature de l\u2019acheteur reçue ✓', description: 'Le document signé sera utilisé tel quel à la génération.' });
    }
  }, [waStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  const requestWaSignature = async () => {
    if (!docSale) return;
    if (!docForm.buyer.trim()) { toast({ title: 'Renseignez d\u2019abord le nom de l\u2019acheteur', variant: 'destructive' }); return; }
    setWaCreating(true);
    try {
      const data = (docPack && docPack.saleId === docKey(docSale) ? docPack.data : null) ?? await customFetch<Record<string, unknown>>(docBase(docSale));
      // The buyer signs the invoice when one is being generated, otherwise the consent form
      const docKind: 'invoice' | 'consent' = docForm.genInvoice ? 'invoice' : 'consent';
      let num = 'PROVISOIRE';
      if (docKind === 'invoice' && docForm.recordInvoice) {
        // Record the official invoice number BEFORE the buyer signs, so the signed
        // snapshot carries the final number (recording is idempotent per sale)
        const inv = await customFetch<{ number: string }>(`${docBase(docSale)}/invoice`, {
          method: 'POST',
          body: JSON.stringify({ customerName: docForm.buyer.trim(), customerPhone: docForm.buyerPhone.trim() || null, amount: Number(docForm.price) || undefined }),
        });
        num = inv.number;
        qc.invalidateQueries({ queryKey: ['dealer-billing', dealerId] });
      }
      const vars = buildDocVars(data, num);
      vars.acheteur = docForm.buyer.trim();
      const content = fillTpl(composedTplOf(docKind), vars).replace(/\[\[SIGNATURE:/g, '[[SIGNATURE :');
      const channel = docForm.signMode === 'inapp' ? 'inapp' : 'whatsapp';
      const { token } = await customFetch<{ token: string }>(`/api/dealers/${dealerId}/signature-requests`, {
        method: 'POST',
        body: JSON.stringify({
          content,
          buyerName: docForm.buyer.trim(),
          buyerPhone: docForm.buyerPhone.trim() || null,
          docKind,
          channel,
          // Target binding: the server refuses to attach this signature to any other sale
          saleKind: docSale.source === 'manual' ? 'manual' : 'listing',
          saleId: docSale.id,
        }),
      });
      waToastShown.current = false;
      setWaSign({ token, signature: null, content, docKind });
      qc.invalidateQueries({ queryKey: ['wa-sign-list', dealerId] });
      if (channel === 'inapp') {
        toast({ title: 'Demande envoyée sur AutoMoto', description: 'L\u2019acheteur a reçu une notification pour signer le document.' });
      } else {
        const link = `${window.location.origin}/signer/${token}`;
        const msg = encodeURIComponent(`Bonjour ${docForm.buyer.trim()}, merci de lire et signer votre document de vente en ligne : ${link}`);
        const digits = docForm.buyerPhone.replace(/\D/g, '');
        window.open(digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`, '_blank');
      }
    } catch (e) {
      const msg = e instanceof Error && /compte automoto/i.test(e.message) ? e.message : 'Impossible de créer le lien de signature';
      toast({ title: msg, variant: 'destructive' });
    }
    setWaCreating(false);
  };
  // Recent signature requests (shown in electronic mode) + cancel for pending ones
  type WaReq = { id: number; token: string; buyerName: string | null; status: string; createdAt: string; signedAt: string | null };
  const { data: waList } = useQuery<WaReq[]>({
    queryKey: ['wa-sign-list', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/signature-requests`),
    enabled: docSale != null && docForm.signMode !== 'print',
  });
  const cancelWaRequest = async (token: string) => {
    try {
      await customFetch(`/api/dealers/${dealerId}/signature-requests/${token}`, { method: 'DELETE' });
      if (waSign?.token === token) { setWaSign(null); waToastShown.current = false; }
      qc.invalidateQueries({ queryKey: ['wa-sign-list', dealerId] });
      toast({ title: 'Demande de signature annulée' });
    } catch { toast({ title: 'Impossible d\u2019annuler cette demande', variant: 'destructive' }); }
  };
  // "Send on AutoMoto" only works when the buyer's phone matches an account
  const buyerDigits = docForm.buyerPhone.replace(/\D/g, '');
  const confirmDigits = confirmPhone.replace(/\D/g, '');
  const phoneConfirmed = buyerDigits.length >= 8 && buyerDigits === confirmDigits;
  const { data: buyerAccount } = useQuery<{ exists: boolean; name: string | null }>({
    queryKey: ['buyer-account', dealerId, buyerDigits],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/buyer-account?phone=${encodeURIComponent(docForm.buyerPhone.trim())}`),
    enabled: docSale != null && docForm.signMode === 'inapp' && phoneConfirmed,
  });
  const [docGenerating, setDocGenerating] = useState(false);
  // Data pack keyed by sale id so a stale response can never leak into another sale's
  // dialog or documents (generation refuses a pack whose saleId doesn't match).
  const [docPack, setDocPack] = useState<{ saleId: string; data: Record<string, unknown> } | null>(null);
  const docSaleIdRef = useRef<string | null>(null);
  // Manual and listing sales live in different tables, so their ids can collide — key everything by source+id.
  const docKey = (sl: Sale) => `${sl.source}:${sl.id}`;
  const docBase = (sl: Sale) => `/api/dealers/${dealerId}/documents/${sl.source === 'manual' ? 'manual-sale' : 'sale'}/${sl.id}`;
  const [docPreviewKind, setDocPreviewKind] = useState<'invoice' | 'consent'>('invoice');
  const openDocDialog = (sl: Sale) => {
    setDocSale(sl);
    setDocPack(null);
    docSaleIdRef.current = docKey(sl);
    setDocPreviewKind('invoice');
    const invSt = structOf('invoice');
    // Facture acheteur : toujours le montant réel payé (le prix annoncé ne concerne que le reversement au propriétaire)
    const initPrice = String(sl.soldPrice ?? sl.price);
    const initConditions = invSt?.conditions || 'Véhicule vendu en l\u2019état, essayé et accepté par l\u2019acheteur. Aucune reprise après signature.';
    setDocForm({ buyer: '', buyerPhone: '', buyerIdType: '', buyerIdNumber: '', price: initPrice, conditions: initConditions, genInvoice: true, genConsent: true, recordInvoice: true, signMode: 'print' });
    setSignatures({ vendeur: null, acheteur: null });
    setWaSign(null); waToastShown.current = false;
    setConfirmPhone('');
    // Pre-populate from the sale data pack: linked invoice (buyer, phone, price) and
    // the warranty/conditions entered when the vehicle was put up for sale.
    // Only untouched fields are filled — user edits are never overwritten.
    customFetch<Record<string, unknown>>(docBase(sl)).then(data => {
      if (docSaleIdRef.current !== docKey(sl)) return; // dialog moved on — drop stale response
      setDocPack({ saleId: docKey(sl), data });
      const inv = data.invoice as { number?: string; customerName?: string; customerPhone?: string | null; amount?: number } | null;
      const garantie = String(data.garantie ?? '').trim();
      const saleConds = String(data.conditions ?? '').trim();
      const extra = [saleConds, garantie].filter(Boolean).join('\n');
      setDocForm(f => ({
        ...f,
        buyer: f.buyer || inv?.customerName || String(data.acheteur ?? '') || '',
        buyerPhone: f.buyerPhone || inv?.customerPhone || String(data.acheteur_tel ?? ''),
        buyerIdType: f.buyerIdType || String(data.piece_type ?? ''),
        buyerIdNumber: f.buyerIdNumber || String(data.piece_numero ?? ''),
        price: inv?.amount && f.price === initPrice ? String(inv.amount)
          : (data.prix && f.price === initPrice ? String(data.prix) : f.price),
        conditions: extra && f.conditions === initConditions ? extra + '\n' + initConditions : f.conditions,
      }));
    }).catch(() => null);
  };
  // Shared var-builder so the live preview matches the printed output exactly
  const buildDocVars = (data: Record<string, unknown>, num: string): Record<string, string> => ({
    numero: num,
    concession: String(data.concession ?? ''),
    concession_adresse: String(data.concession_adresse ?? ''),
    date: (docSale?.soldAt ? String(docSale.soldAt).slice(0, 10) : new Date().toISOString().slice(0, 10)).split('-').reverse().join('/'),
    acheteur: docForm.buyer.trim() || '____________________',
    acheteur_tel: docForm.buyerPhone.trim() || '____________________',
    vehicule: String(data.vehicule ?? docSale?.title ?? ''),
    plaque: String(data.plaque || '____________________'),
    vin: String(data.vin || '____________________'),
    annee: String(data.annee || '____'),
    couleur: String(data.couleur || '________'),
    kilometrage: data.kilometrage ? new Intl.NumberFormat('fr-FR').format(Number(data.kilometrage)) : '________',
    prix: new Intl.NumberFormat('fr-FR').format(Number(docForm.price) || Number(data.prix) || 0),
    piece: docForm.buyerIdNumber.trim() ? `${docForm.buyerIdType.trim() || 'Pièce'} n° ${docForm.buyerIdNumber.trim()}` : '____________________',
    prix_ht: (() => {
      const ttc = Number(docForm.price) || Number(data.prix) || 0;
      const rate = Number(data.vatRate) || 0;
      return new Intl.NumberFormat('fr-FR').format(rate > 0 ? Math.round(ttc / (1 + rate / 100)) : ttc);
    })(),
    tva: (() => {
      const ttc = Number(docForm.price) || Number(data.prix) || 0;
      const rate = Number(data.vatRate) || 0;
      return new Intl.NumberFormat('fr-FR').format(rate > 0 ? ttc - Math.round(ttc / (1 + rate / 100)) : 0);
    })(),
    prix_detail: (() => {
      const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
      const ttc = Number(docForm.price) || Number(data.prix) || 0;
      const rate = Number(data.vatRate) || 0;
      if (rate <= 0) return `PRIX DE VENTE : ${fmt(ttc)} FCFA`;
      const ht = Math.round(ttc / (1 + rate / 100));
      return `PRIX DE VENTE TTC : ${fmt(ttc)} FCFA\ndont TVA (${rate} %) : ${fmt(ttc - ht)} FCFA — Prix HT : ${fmt(ht)} FCFA`;
    })(),
    conditions: docForm.conditions.trim() || 'Aucune condition particulière.',
  });
  const fillTpl = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '________');
  const composedTplOf = (kind: 'invoice' | 'consent') => {
    const st = structOf(kind);
    if (st) return composeStruct(st, kind);
    return docTemplates.find(t => t.kind === kind)?.body ?? '';
  };
  const printDocs = (docs: { content: string }[], head: { logo: string; name: string; address: string }) => {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escAttr = (t: string) => esc(t).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    // Only http(s) or same-origin paths may reach the img src attribute
    const safeLogo = /^(https?:\/\/|\/)/i.test(head.logo.trim()) ? head.logo.trim() : '';
    const w = window.open('', '_blank');
    if (!w) { toast({ title: 'Autorisez les pop-ups pour imprimer les documents', variant: 'destructive' }); return false; }
    const letterhead = `<div class="lh">${safeLogo ? `<img src="${escAttr(safeLogo)}" alt="" />` : ''}<div class="lh-t"><div class="lh-n">${esc(head.name)}</div>${head.address ? `<div class="lh-a">${esc(head.address)}</div>` : ''}</div></div>`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Documents de vente</title>
      <style>
        body{font-family:Georgia,'Times New Roman',serif;margin:2cm 2.2cm;font-size:13px;line-height:1.65;color:#1a1a1a}
        pre{white-space:pre-wrap;font-family:inherit;margin:0}
        .doc{page-break-after:always}.doc:last-child{page-break-after:auto}
        .lh{display:flex;align-items:center;gap:14px;border-bottom:3px double #1a1a1a;padding-bottom:12px;margin-bottom:20px}
        .lh img{height:56px;width:auto;max-width:140px;object-fit:contain}
        .lh-n{font-size:19px;font-weight:bold;letter-spacing:.4px}
        .lh-a{font-size:11px;color:#555;margin-top:2px}
        .ft{margin-top:26px;border-top:1px solid #999;padding-top:6px;font-size:10px;color:#777;text-align:center}
        .sig{margin:10px 0 2px}
        .sig img{height:64px;width:auto;max-width:260px;display:block;border-bottom:1px solid #999;padding-bottom:2px}
        .sig-l{font-size:11px;color:#555;margin-top:2px}
      </style></head><body>${docs.map(d => {
        // Electronic-signature markers become images; everything else stays escaped text
        const SIG_RE = /\[\[SIGNATURE:([^:\]]*):(data:image\/png;base64,[A-Za-z0-9+/=]+)\]\]/g;
        let html = ''; let last = 0; let m: RegExpExecArray | null;
        while ((m = SIG_RE.exec(d.content)) !== null) {
          html += `<pre>${esc(d.content.slice(last, m.index))}</pre>`;
          html += `<div class="sig"><img src="${escAttr(m[2])}" alt="" /><div class="sig-l">${esc(m[1])}</div></div>`;
          last = m.index + m[0].length;
        }
        html += `<pre>${esc(d.content.slice(last))}</pre>`;
        return `<div class="doc">${letterhead}${html}<div class="ft">${esc(head.name)}${head.address ? ' — ' + esc(head.address) : ''} — Document généré via AutoMoto</div></div>`;
      }).join('')}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
    return true;
  };

  // Archived documents for the sale currently open in the dialog
  interface ArchivedDoc { id: number; kind: 'invoice' | 'consent'; number: string | null; content: string; createdAt: string; }
  const { data: archivedDocs = [] } = useQuery<ArchivedDoc[]>({
    queryKey: ['sale-doc-archive', dealerId, docSale ? docKey(docSale) : null],
    queryFn: () => customFetch(`${docBase(docSale!)}/archive`),
    enabled: docSale != null,
  });
  const [docHead, setDocHead] = useState<{ logo: string; name: string; address: string } | null>(null);
  const reprintArchived = async (doc: ArchivedDoc) => {
    let head = docHead;
    if (!head) {
      try {
        const data = await customFetch<Record<string, unknown>>(docBase(docSale!));
        head = { logo: String(data.logo ?? ''), name: String(data.concession ?? ''), address: String(data.concession_adresse ?? '') };
        setDocHead(head);
      } catch { head = { logo: '', name: '', address: '' }; }
    }
    printDocs([{ content: doc.content }], head);
  };

  // ── Manual (direct) sale form ──
  const emptyManualSale = () => ({ vehicle: '', buyerName: '', buyerIdType: '', buyerIdNumber: '', vehicleColor: '', vehicleMileage: '', amount: '', amountTaxMode: 'ttc' as 'ttc' | 'ht', date: new Date().toISOString().slice(0, 10), note: '', stockId: '', listingId: '', commissionAmount: '', declaredPrice: '', hasConditions: false, conditionsText: '', hasWarranty: false, warrantyText: '' });
  interface LiveListing { id: number; title: string; price: number; }
  const { data: liveListingsRes } = useQuery<{ items: LiveListing[] }>({
    queryKey: ['dealer-live-listings', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/listings?status=live&limit=50`),
    enabled: tab === 'sales',
    staleTime: 60_000,
  });
  const liveListings = liveListingsRes?.items ?? [];
  const [showSaleForm, setShowSaleForm] = useState(false);
  // Dépôt-vente payout: one-way, journaled server-side
  const settleConsignment = useMutation({
    mutationFn: (stockId: number) => customFetch(`/api/dealers/${dealerId}/stock/${stockId}/settle-client`, { method: 'POST' }),
    onSuccess: () => {
      toast({ title: 'Reversement au client enregistré ✓', description: 'L\u2019opération a été inscrite au journal.' });
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
      qc.invalidateQueries({ queryKey: ['dealer-stock-options', dealerId] });
    },
    onError: (err) => toast({ title: err instanceof Error && err.message.length < 140 ? err.message : 'Échec de l\u2019enregistrement', variant: 'destructive' }),
  });
  const [saleForm, setSaleForm] = useState(emptyManualSale());
  // Agreed margin: the commission is prefilled from commissionPercent unless the user
  // has typed in the field themselves (override survives amount edits; resets with the form).
  const [commissionTouched, setCommissionTouched] = useState(false);
  // Dépôt-vente: the selected stock vehicle (direct) or the stock row married to the
  // selected listing belongs to a client — a commission is then required.
  const consignmentStock = useMemo(() => {
    if (saleForm.listingId) return stockOptions.find(o => o.listingId === Number(saleForm.listingId) && o.ownership === 'client' && o.status !== 'sold') ?? null;
    if (saleForm.stockId) { const o = stockById.get(Number(saleForm.stockId)); return o?.ownership === 'client' ? o : null; }
    return null;
  }, [saleForm.listingId, saleForm.stockId, stockOptions, stockById]);
  // Switching vehicle (or closing the form) clears any stale commission and override flag
  useEffect(() => {
    setCommissionTouched(false);
    setSaleForm(f => (f.commissionAmount === '' && f.declaredPrice === '') ? f : { ...f, commissionAmount: '', declaredPrice: '' });
  }, [consignmentStock?.id, showSaleForm]);
  useEffect(() => {
    if (!showSaleForm || !consignmentStock || consignmentStock.commissionPercent == null || commissionTouched) return;
    const base = Number(saleForm.declaredPrice) > 0 ? Number(saleForm.declaredPrice) : Number(saleForm.amount);
    if (!(base > 0)) return;
    const next = String(Math.round(base * consignmentStock.commissionPercent / 100));
    setSaleForm(f => f.commissionAmount === next ? f : { ...f, commissionAmount: next });
  }, [showSaleForm, consignmentStock, commissionTouched, saleForm.amount, saleForm.declaredPrice]);

  const [saleSaving, setSaleSaving] = useState(false);
  // Editing an existing sale (corrections are audit-logged server-side)
  const [saleEditingId, setSaleEditingId] = useState<number | null>(null);
  const [listingSaleEdit, setListingSaleEdit] = useState<{ id: number; title: string; price: string; date: string } | null>(null);
  const saveManualSale = async () => {
    if (!saleForm.listingId && (!saleForm.vehicle.trim() || !Number(saleForm.amount))) { toast({ title: 'Véhicule et montant sont requis', variant: 'destructive' }); return; }
    if (saleEditingId == null && consignmentStock && (saleForm.commissionAmount === '' || !Number.isFinite(Number(saleForm.commissionAmount)))) {
      toast({ title: 'Ce véhicule est en dépôt-vente : indiquez la commission de la concession', variant: 'destructive' }); return;
    }
    setSaleSaving(true);
    try {
      if (saleEditingId != null) {
        await customFetch(`/api/dealers/${dealerId}/accounting/manual-sales/${saleEditingId}`, { method: 'PATCH', body: JSON.stringify({
          vehicle: saleForm.vehicle.trim(), buyerName: saleForm.buyerName.trim() || null,
          buyerIdType: saleForm.buyerIdType || null, buyerIdNumber: saleForm.buyerIdNumber.trim() || null,
          amountTaxMode: saleForm.amountTaxMode,
          vehicleColor: saleForm.vehicleColor.trim() || null,
          vehicleMileage: saleForm.vehicleMileage !== '' && Number.isFinite(Number(saleForm.vehicleMileage)) ? Number(saleForm.vehicleMileage) : null,
          conditionsText: saleForm.hasConditions && saleForm.conditionsText.trim() ? saleForm.conditionsText.trim() : null,
          warrantyText: saleForm.hasConditions && saleForm.hasWarranty && saleForm.warrantyText.trim() ? saleForm.warrantyText.trim() : null,
          amount: Number(saleForm.amount), date: saleForm.date, note: saleForm.note.trim() || null,
        }) });
        toast({ title: 'Vente corrigée ✓', description: 'La correction a été inscrite au journal.' });
        setShowSaleForm(false); setSaleForm(emptyManualSale()); setSaleEditingId(null);
        qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
        setSaleSaving(false);
        return;
      }
      await customFetch(`/api/dealers/${dealerId}/accounting/manual-sales`, { method: 'POST', body: JSON.stringify(
        saleForm.listingId
          ? { listingId: Number(saleForm.listingId), amount: Number(saleForm.amount) || null,
              buyerName: saleForm.buyerName.trim() || null, buyerIdType: saleForm.buyerIdType || null, buyerIdNumber: saleForm.buyerIdNumber.trim() || null,
              ...(consignmentStock ? { commissionAmount: Number(saleForm.commissionAmount), clientDeclaredPrice: saleForm.declaredPrice !== '' ? Number(saleForm.declaredPrice) : null } : {}) }
          : {
              vehicle: saleForm.vehicle.trim(), buyerName: saleForm.buyerName.trim() || null,
              buyerIdType: saleForm.buyerIdType || null, buyerIdNumber: saleForm.buyerIdNumber.trim() || null,
              amountTaxMode: saleForm.amountTaxMode,
              vehicleColor: saleForm.vehicleColor.trim() || null,
              vehicleMileage: saleForm.vehicleMileage !== '' && Number.isFinite(Number(saleForm.vehicleMileage)) ? Number(saleForm.vehicleMileage) : null,
              conditionsText: saleForm.hasConditions && saleForm.conditionsText.trim() ? saleForm.conditionsText.trim() : null,
              warrantyText: saleForm.hasConditions && saleForm.hasWarranty && saleForm.warrantyText.trim() ? saleForm.warrantyText.trim() : null,
              amount: Number(saleForm.amount), date: saleForm.date, note: saleForm.note.trim() || null,
              stockId: saleForm.stockId ? Number(saleForm.stockId) : null,
              ...(consignmentStock ? { commissionAmount: Number(saleForm.commissionAmount), clientDeclaredPrice: saleForm.declaredPrice !== '' ? Number(saleForm.declaredPrice) : null } : {}),
            }
      ) });
      toast({ title: 'Vente enregistrée ✓' });
      setShowSaleForm(false); setSaleForm(emptyManualSale());
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
      qc.invalidateQueries({ queryKey: ['dealer-stock-options', dealerId] });
    } catch { toast({ title: 'Échec de l\u2019enregistrement de la vente', variant: 'destructive' }); }
    setSaleSaving(false);
  };
  const startSaleEdit = (sl: Sale) => {
    setSaleEditingId(sl.id);
    setSaleForm({
      ...emptyManualSale(),
      vehicle: sl.title, buyerName: sl.buyerName ?? '', buyerIdType: sl.buyerIdType ?? '', buyerIdNumber: sl.buyerIdNumber ?? '',
      vehicleColor: (sl as any).vehicleColor ?? '', vehicleMileage: (sl as any).vehicleMileage != null ? String((sl as any).vehicleMileage) : '',
      amount: String(sl.price), amountTaxMode: ((sl as any).amountTaxMode ?? 'ttc') as 'ttc' | 'ht',
      date: sl.soldAt ? String(sl.soldAt).slice(0, 10) : new Date().toISOString().slice(0, 10),
      note: sl.note ?? '',
      hasConditions: !!((sl as any).conditionsText || (sl as any).warrantyText),
      conditionsText: (sl as any).conditionsText ?? '', hasWarranty: !!(sl as any).warrantyText, warrantyText: (sl as any).warrantyText ?? '',
    });
    setListingSaleEdit(null); // only one correction form at a time
    setShowSaleForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const saveListingSaleEdit = async () => {
    if (!listingSaleEdit) return;
    if (!Number(listingSaleEdit.price)) { toast({ title: 'Montant invalide', variant: 'destructive' }); return; }
    setSaleSaving(true);
    try {
      await customFetch(`/api/dealers/${dealerId}/accounting/sales/listing/${listingSaleEdit.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ soldPrice: Number(listingSaleEdit.price), soldAt: listingSaleEdit.date }),
      });
      toast({ title: 'Vente corrigée ✓', description: 'La correction a été inscrite au journal.' });
      setListingSaleEdit(null);
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
    } catch { toast({ title: 'Échec de la correction', variant: 'destructive' }); }
    setSaleSaving(false);
  };
  // In-app confirmation (window.confirm is blocked in the embedded preview); cancelling
  // keeps the row visible, struck through, and writes a journal entry server-side.
  const [saleCancelConfirmId, setSaleCancelConfirmId] = useState<string | null>(null);
  const [saleCancelReason, setSaleCancelReason] = useState('');
  const [saleCancelling, setSaleCancelling] = useState(false);
  const cancelSale = async (sl: Sale) => {
    if (!saleCancelReason.trim()) { toast({ title: 'Indiquez le motif de l\u2019annulation', variant: 'destructive' }); return; }
    setSaleCancelling(true);
    try {
      await customFetch(sl.source === 'manual'
        ? `/api/dealers/${dealerId}/accounting/manual-sales/${sl.id}/cancel`
        : `/api/dealers/${dealerId}/accounting/sales/listing/${sl.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: saleCancelReason.trim() }) });
      toast({ title: 'Vente annulée ✓', description: sl.source === 'manual'
        ? 'La ligne reste visible barrée et l\u2019annulation est inscrite au journal.'
        : 'La ligne reste barrée, l\u2019annonce est remise en vente et l\u2019annulation est inscrite au journal.' });
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
      qc.invalidateQueries({ queryKey: ['dealer-listings', dealerId] });
    } catch { toast({ title: 'Échec de l\u2019annulation', variant: 'destructive' }); }
    setSaleCancelConfirmId(null);
    setSaleCancelReason('');
    setSaleCancelling(false);
  };

  const generateDocs = async () => {
    if (!docSale) return;
    if (!docForm.buyer.trim()) { toast({ title: 'Nom de l\u2019acheteur requis', variant: 'destructive' }); return; }
    setDocGenerating(true);
    try {
      const data = (docPack && docPack.saleId === docKey(docSale) ? docPack.data : null) ?? await customFetch<Record<string, unknown>>(docBase(docSale));
      // Official number comes from the register (idempotent: one invoice per sale);
      // without recording, the printed number is explicitly provisional.
      let num = 'PROVISOIRE';
      if (docForm.genInvoice && docForm.recordInvoice) {
        const inv = await customFetch<{ number: string }>(`${docBase(docSale)}/invoice`, {
          method: 'POST',
          body: JSON.stringify({
            customerName: docForm.buyer.trim(),
            customerPhone: docForm.buyerPhone.trim() || null,
            amount: Number(docForm.price) || undefined,
          }),
        });
        num = inv.number;
        qc.invalidateQueries({ queryKey: ['dealer-billing', dealerId] });
      }
      const vars = buildDocVars(data, num);
      vars.acheteur = docForm.buyer.trim();
      const fill = (tpl: string) => fillTpl(tpl, vars);
      const tplOf = composedTplOf;
      const parts: { kind: 'invoice' | 'consent'; content: string }[] = [];
      if (docForm.genInvoice) parts.push({ kind: 'invoice', content: fill(tplOf('invoice')) });
      if (docForm.genConsent) parts.push({ kind: 'consent', content: fill(tplOf('consent')) });
      if (!parts.length) { toast({ title: 'Choisissez au moins un document', variant: 'destructive' }); setDocGenerating(false); return; }
      // Anti-forgery: neutralize signature-marker lookalikes coming from templates or
      // buyer-typed fields so only the genuine markers appended below render as signatures.
      parts.forEach(pt => { pt.content = pt.content.replace(/\[\[SIGNATURE:/g, '[[SIGNATURE :'); });
      if (docForm.signMode !== 'print') {
        // The remote signature only counts if the document it covers is being generated
        const remote = waSign?.signature ? waSign : null;
        if (remote && !parts.some(pt => pt.kind === remote.docKind)) {
          toast({
            title: `La signature à distance porte sur ${remote.docKind === 'invoice' ? 'la facture' : 'la décharge'}, qui n\u2019est pas cochée`,
            description: 'Cochez ce document ou refaites une demande de signature.',
            variant: 'destructive',
          });
          setDocGenerating(false); return;
        }
        if (!signatures.vendeur && !signatures.acheteur && !remote) {
          toast({ title: 'Dessinez au moins une signature (ou choisissez la signature manuscrite)', variant: 'destructive' });
          setDocGenerating(false); return;
        }
        const stamp = `Document signé électroniquement le ${new Date().toLocaleString('fr-FR')} via AutoMoto.`;
        parts.forEach(pt => {
          const lines: string[] = [];
          if (signatures.vendeur) lines.push(`[[SIGNATURE:Signature du vendeur:${signatures.vendeur}]]`);
          if (remote && pt.kind === remote.docKind) {
            // The buyer remotely signed an exact snapshot: archive/print THAT text,
            // never the (possibly re-edited) form content, and attach the remote
            // signature only to this consent — never to the invoice.
            if (remote.content) pt.content = remote.content;
            lines.push(`[[SIGNATURE:Signature de l\u2019acheteur (signée à distance):${remote.signature}]]`);
          } else if (signatures.acheteur) {
            lines.push(`[[SIGNATURE:Signature de l\u2019acheteur:${signatures.acheteur}]]`);
          }
          if (lines.length) pt.content += '\n' + lines.join('\n') + '\n' + stamp;
        });
      }
      const head = { logo: String(data.logo ?? ''), name: String(data.concession ?? ''), address: String(data.concession_adresse ?? '') };
      setDocHead(head);
      if (!printDocs(parts, head)) { setDocGenerating(false); return; }
      // Archive exact copies so they can be reprinted identically later
      await Promise.all(parts.map(pt =>
        customFetch(`${docBase(docSale)}/archive`, {
          method: 'POST',
          body: JSON.stringify({ kind: pt.kind, content: pt.content, number: pt.kind === 'invoice' ? num : null }),
        }).catch(() => null)));
      qc.invalidateQueries({ queryKey: ['sale-doc-archive', dealerId, docKey(docSale)] });
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
      setDocSale(null); docSaleIdRef.current = null; setWaSign(null);
    } catch { toast({ title: 'Échec de la génération des documents', variant: 'destructive' }); }
    setDocGenerating(false);
  };
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // When navigating from Stock panel: jump to Dépenses tab and pre-fill the form
  useEffect(() => {
    if (focusStockId == null) return;
    setTab('expenses');
    setEditingId(null);
    setForm({ ...emptyForm, stockId: String(focusStockId), category: 'vehicles' });
    setShowForm(true);
  }, [focusStockId]);

  // ── Invoice (Facturation) form ──
  const [invDirection, setInvDirection] = useState<'issued' | 'received'>('issued');
  const [invForm, setInvForm] = useState(emptyInvForm());
  const [showInvForm, setShowInvForm] = useState(false);
  const [invEditingId, setInvEditingId] = useState<number | null>(null);
  const [invSaving, setInvSaving] = useState(false);
  const [invAttachment, setInvAttachment] = useState('');
  const [uploadingInvAtt, setUploadingInvAtt] = useState(false);

  const saveInvoice = async () => {
    if (!invForm.customerName.trim() || !invForm.label.trim() || !invForm.amount || Number(invForm.amount) <= 0) {
      toast({ title: 'Client, objet et montant sont requis', variant: 'destructive' }); return;
    }
    if (invForm.dueDate < invForm.issueDate) {
      toast({ title: "L'échéance doit être après la date d'émission", variant: 'destructive' }); return;
    }
    setInvSaving(true);
    try {
      const body = JSON.stringify({ ...invForm, direction: invDirection, amount: Number(invForm.amount), customerPhone: invForm.customerPhone || null, note: invForm.note || null, attachmentUrl: invAttachment || null });
      if (invEditingId != null) {
        await customFetch(`/api/dealers/${dealerId}/invoicing/${invEditingId}`, { method: 'PATCH', body });
        toast({ title: 'Facture modifiée ✓' });
      } else {
        await customFetch(`/api/dealers/${dealerId}/invoicing`, { method: 'POST', body });
        toast({ title: 'Facture créée ✓' });
      }
      setInvForm(emptyInvForm()); setShowInvForm(false); setInvEditingId(null); setInvAttachment('');
      refetchBilling();
    } catch { toast({ title: 'Erreur lors de l\u2019enregistrement', variant: 'destructive' }); }
    setInvSaving(false);
  };

  const setInvoiceStatus = async (inv: DealerInvoice, status: 'pending' | 'paid') => {
    try {
      await customFetch(`/api/dealers/${dealerId}/invoicing/${inv.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast({ title: status === 'paid' ? `Facture ${inv.number} ${inv.direction === 'received' ? 'payée' : 'encaissée'} ✓` : `Facture ${inv.number} repassée en attente` });
      refetchBilling();
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  const deleteInvoice = async (inv: DealerInvoice) => {
    if (!confirm(`Supprimer la facture ${inv.number} (${inv.customerName}) ?`)) return;
    try {
      await customFetch(`/api/dealers/${dealerId}/invoicing/${inv.id}`, { method: 'DELETE' });
      toast({ title: 'Facture supprimée' });
      refetchBilling();
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm(emptyForm); };

  const saveExpense = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({ ...form, amount: Number(form.amount), receiptUrl: form.receiptUrl || null, stockId: form.stockId ? Number(form.stockId) : null });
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
    setForm({ category: e.category, label: e.label, amount: String(e.amount), date: e.date, note: e.note ?? '', receiptUrl: e.receiptUrl ?? '', stockId: e.stockId != null ? String(e.stockId) : '' });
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

  const today = new Date().toISOString().slice(0, 10);
  const invStatus = (i: DealerInvoice) => i.status === 'paid' ? 'paid' : (i.dueDate < today ? 'overdue' : 'pending');
  const directionBilling = useMemo(() => billing.filter(i => (i.direction ?? 'issued') === invDirection), [billing, invDirection]);
  const filteredBilling = useMemo(() => directionBilling.filter(i =>
    !q || i.customerName.toLowerCase().includes(q) || i.label.toLowerCase().includes(q) || i.number.toLowerCase().includes(q)
  ), [directionBilling, q]);
  const billTotals = useMemo(() => {
    let paid = 0, pending = 0, overdue = 0;
    for (const i of directionBilling) {
      if (i.status === 'paid') paid += i.amount;
      else if (i.dueDate < today) overdue += i.amount;
      else pending += i.amount;
    }
    return { paid, pending, overdue };
  }, [directionBilling, today]);

  const filteredAudit = useMemo(() => audit.filter(a =>
    !q || a.details.toLowerCase().includes(q) || (a.actorName ?? '').toLowerCase().includes(q)
  ), [audit, q]);

  // ── Totals ──
  const totalSales    = vatTotals.ttc;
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
    } else if (tab === 'billing') {
      downloadCsv(`facturation-${range.start}-${range.end}.csv`,
        ['N°', 'Sens', invDirection === 'received' ? 'Fournisseur' : 'Client', 'Téléphone', 'Objet', 'Montant (XOF)', 'Émise le', 'Échéance', 'Statut', 'Réglée le'],
        filteredBilling.map(i => [i.number, i.direction === 'received' ? 'Reçue (à payer)' : 'Émise (à encaisser)', i.customerName, i.customerPhone, i.label, i.amount, i.issueDate, i.dueDate,
          invStatus(i) === 'paid' ? (i.direction === 'received' ? 'Payée' : 'Encaissée') : invStatus(i) === 'overdue' ? 'En retard' : 'En attente',
          i.paidAt ? new Date(i.paidAt).toLocaleDateString('fr-FR') : '']));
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

  const loading = tab === 'sales' ? salesLoading : tab === 'expenses' ? expLoading : tab === 'audit' ? auditLoading : tab === 'billing' ? billLoading : invLoading;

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
          {dealerVatRate > 0 && (
            <p className="text-[10px] text-muted-foreground mt-0.5">HT {fmtXof(vatTotals.ht)} · TVA {fmtXof(vatTotals.tva)}</p>
          )}
          {vatEditing ? (
            <span className="flex items-center gap-1 mt-0.5">
              <input type="number" min={0} max={50} value={vatDraft} onChange={e => setVatDraft(e.target.value)}
                className="w-14 border border-border rounded px-1 py-0.5 text-[11px] bg-background" />
              <button onClick={saveVatRate} className="text-[10px] font-semibold text-primary hover:underline">OK</button>
              <button onClick={() => setVatEditing(false)} className="text-[10px] text-muted-foreground hover:underline">Annuler</button>
            </span>
          ) : (
            <button onClick={() => { setVatDraft(String(dealerVatRate)); setVatEditing(true); }}
              className="text-[10px] text-muted-foreground hover:text-foreground hover:underline mt-0.5">TVA : {dealerVatRate} % ✎</button>
          )}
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
          {([['sales', 'Ventes'], ['expenses', 'Dépenses'], ['billing', 'Facturation'], ['invoices', 'Factures automatiques'], ['documents', 'Documents'], ['audit', 'Journal']] as const).map(([id, label]) => (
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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {!showSaleForm && (
              <Button size="sm" onClick={() => setShowSaleForm(true)}><Plus className="w-4 h-4 mr-2" />Enregistrer une vente</Button>
            )}
            <p className="text-xs text-muted-foreground">Les véhicules marqués « vendus » sur vos annonces apparaissent automatiquement. Utilisez ce bouton pour une vente directe sans annonce.</p>
          </div>
          {showSaleForm && (
            <form className="bg-card border border-border rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              onSubmit={e => { e.preventDefault(); saveManualSale(); }}>
              <div className="lg:col-span-3 text-sm font-semibold">{saleEditingId != null ? 'Corriger la vente directe (inscrit au journal)' : 'Vente directe'}</div>
              {saleEditingId == null && (<div>
                <label className="text-[11px] font-semibold text-muted-foreground">Annonce en vente (facultatif)</label>
                <select value={saleForm.listingId}
                  onChange={e => {
                    const v = e.target.value;
                    const l = v ? liveListings.find(x => x.id === Number(v)) : undefined;
                    setSaleForm(f => ({ ...f, listingId: v, stockId: v ? '' : f.stockId, vehicle: l ? l.title : (v ? f.vehicle : ''), amount: l ? String(l.price) : f.amount }));
                  }}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  <option value="">— Pas d'annonce —</option>
                  {liveListings.map(l => <option key={l.id} value={String(l.id)}>{l.title}</option>)}
                </select>
                <p className="text-[10px] text-muted-foreground mt-0.5">L'annonce sera marquée « vendue », comme depuis la page de l'annonce.</p>
              </div>)}
              {saleEditingId == null && (<div>
                <label className="text-[11px] font-semibold text-muted-foreground">Véhicule du stock (facultatif)</label>
                <select value={saleForm.stockId} disabled={!!saleForm.listingId}
                  onChange={e => {
                    const v = e.target.value;
                    const o = v ? stockById.get(Number(v)) : undefined;
                    setSaleForm(f => ({ ...f, stockId: v, vehicle: o ? stockLabel(o) : f.vehicle,
                      vehicleColor: o?.color ?? (v ? '' : f.vehicleColor),
                      vehicleMileage: o?.mileage != null ? String(o.mileage) : (v ? '' : f.vehicleMileage) }));
                  }}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  <option value="">— Hors stock —</option>
                  {stockOptions.filter(o => o.status !== 'sold').map(o => <option key={o.id} value={String(o.id)}>{stockLabel(o)}</option>)}
                </select>
                <p className="text-[10px] text-muted-foreground mt-0.5">Le véhicule sera marqué « vendu » dans le stock.</p>
              </div>)}
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Véhicule *</label>
                <Input value={saleForm.vehicle} disabled={!!saleForm.listingId} onChange={e => setSaleForm(f => ({ ...f, vehicle: e.target.value }))} placeholder="Ex : Toyota Corolla 2018" className="mt-1" />
              </div>
              {!saleForm.listingId && (<>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Couleur</label>
                <Input value={saleForm.vehicleColor} onChange={e => setSaleForm(f => ({ ...f, vehicleColor: e.target.value }))} placeholder="Ex : Gris métallisé" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Kilométrage</label>
                <Input type="number" min={0} value={saleForm.vehicleMileage} onChange={e => setSaleForm(f => ({ ...f, vehicleMileage: e.target.value }))} placeholder="Ex : 85000" className="mt-1" />
              </div>
              </>)}
              {saleEditingId == null && consignmentStock && (
                <div className="lg:col-span-3 bg-violet-50 border border-violet-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="text-xs text-violet-800 sm:col-span-2">
                    <span className="font-semibold">Véhicule en dépôt-vente</span>
                    {consignmentStock.clientName ? <> — propriétaire : <span className="font-semibold">{consignmentStock.clientName}</span></> : null}.
                    Le prix annoncé au client peut différer du montant réel de la vente : le client ne voit que le prix annoncé.
                    Sa part = prix annoncé − commission ; tout le reste revient à la concession.
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-violet-800">Prix annoncé au client (FCFA)</label>
                    <Input type="number" min={0} value={saleForm.declaredPrice}
                      onChange={e => setSaleForm(f => ({ ...f, declaredPrice: e.target.value }))}
                      placeholder={saleForm.amount !== '' ? `Vide = montant réel (${fmtXof(Number(saleForm.amount))})` : 'Vide = montant réel'} className="mt-1 bg-white" />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-violet-800">Commission concession (FCFA) *{consignmentStock.commissionPercent != null ? ` — ${consignmentStock.commissionPercent}% convenu` : ''}</label>
                    <Input type="number" min={0} value={saleForm.commissionAmount}
                      onChange={e => { setCommissionTouched(true); setSaleForm(f => ({ ...f, commissionAmount: e.target.value })); }}
                      placeholder="Ex : 500000" className="mt-1 bg-white" />
                  </div>
                  {(() => {
                    const real = Number(saleForm.amount);
                    const declared = Number(saleForm.declaredPrice) > 0 ? Number(saleForm.declaredPrice) : real;
                    const com = Number(saleForm.commissionAmount);
                    if (!(real > 0) || saleForm.commissionAmount === '' || !(com >= 0) || com > declared) return null;
                    const payout = declared - com;
                    return (
                      <div className="text-xs text-violet-800 sm:col-span-2">
                        À reverser au client : <span className="font-semibold">{fmtXof(payout)}</span>
                        {' '}· Part concession (interne) : <span className="font-semibold">{fmtXof(Math.max(0, real - payout))}</span>
                        {declared !== real && declared < real && <span className="text-violet-600"> (commission {fmtXof(com)} + écart de prix {fmtXof(real - declared)})</span>}
                        {payout > real && <span className="text-red-600 font-semibold"> — attention : le reversement dépasse le montant réel encaissé (perte de {fmtXof(payout - real)})</span>}
                      </div>
                    );
                  })()}
                </div>
              )}
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Acheteur</label>
                <Input value={saleForm.buyerName} onChange={e => setSaleForm(f => ({ ...f, buyerName: e.target.value }))} placeholder="Nom de l'acheteur" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Pièce d'identité de l'acheteur</label>
                <select value={saleForm.buyerIdType} onChange={e => setSaleForm(f => ({ ...f, buyerIdType: e.target.value }))}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  <option value="">— Type de pièce —</option>
                  {['CNI', 'Passeport', 'Permis de conduire', 'Carte consulaire', 'Autre'].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">N° de la pièce</label>
                <Input value={saleForm.buyerIdNumber} onChange={e => setSaleForm(f => ({ ...f, buyerIdNumber: e.target.value }))} placeholder="Ex : CI00123456" className="mt-1" />
              </div>
              {!saleForm.listingId && (<>
              <div className="lg:col-span-3 space-y-2">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-semibold text-muted-foreground">Conditions particulières de vente ?</span>
                  {([['oui', true], ['non', false]] as const).map(([lbl, val]) => (
                    <label key={lbl} className="flex items-center gap-1.5 text-sm">
                      <input type="radio" name="msHasConditions" checked={saleForm.hasConditions === val}
                        onChange={() => setSaleForm(f => ({ ...f, hasConditions: val, ...(val ? {} : { conditionsText: '', hasWarranty: false, warrantyText: '' }) }))} />
                      {lbl === 'oui' ? 'Oui' : 'Non'}
                    </label>
                  ))}
                </div>
                {saleForm.hasConditions && (
                  <>
                    <textarea value={saleForm.conditionsText} onChange={e => setSaleForm(f => ({ ...f, conditionsText: e.target.value }))}
                      rows={2} maxLength={2000} placeholder="Ex : vendu en l'état, contrôle technique à la charge de l'acheteur…"
                      className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y" />
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-semibold text-muted-foreground">Garantie accordée ?</span>
                      {([['oui', true], ['non', false]] as const).map(([lbl, val]) => (
                        <label key={lbl} className="flex items-center gap-1.5 text-sm">
                          <input type="radio" name="msHasWarranty" checked={saleForm.hasWarranty === val}
                            onChange={() => setSaleForm(f => ({ ...f, hasWarranty: val, ...(val ? {} : { warrantyText: '' }) }))} />
                          {lbl === 'oui' ? 'Oui' : 'Non'}
                        </label>
                      ))}
                    </div>
                    {saleForm.hasWarranty && (
                      <textarea value={saleForm.warrantyText} onChange={e => setSaleForm(f => ({ ...f, warrantyText: e.target.value }))}
                        rows={2} maxLength={2000} placeholder="Ex : garantie moteur et boîte 3 mois…"
                        className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y" />
                    )}
                    <p className="text-[10px] text-muted-foreground">Ces informations sont enregistrées avec la vente.</p>
                  </>
                )}
              </div>
              </>)}
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Montant (FCFA) *</label>
                <div className="flex gap-1.5 mt-1">
                  <Input type="number" min={1} value={saleForm.amount} onChange={e => setSaleForm(f => ({ ...f, amount: e.target.value }))} className="flex-1" />
                  <div className="flex rounded-lg border border-border overflow-hidden shrink-0">
                    {(['ttc', 'ht'] as const).map(m => (
                      <button key={m} type="button" onClick={() => setSaleForm(f => ({ ...f, amountTaxMode: m }))}
                        className={`px-2.5 text-xs font-semibold transition-colors ${saleForm.amountTaxMode === m ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:text-foreground'}`}>
                        {m === 'ttc' ? 'TTC' : 'HT'}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">TTC = TVA comprise · HT = hors TVA</p>
              </div>
              {!saleForm.listingId && (<>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Date</label>
                <Input type="date" value={saleForm.date} onChange={e => setSaleForm(f => ({ ...f, date: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Note (facultatif)</label>
                <Input value={saleForm.note} onChange={e => setSaleForm(f => ({ ...f, note: e.target.value }))} placeholder="Mode de paiement, détail…" className="mt-1" />
              </div>
              </>)}
              {!!saleForm.listingId && (
                <div className="lg:col-span-2 flex items-end pb-1">
                  <p className="text-[11px] text-muted-foreground">Date : aujourd'hui. Les infos de l'acheteur pré-remplissent les documents de vente.</p>
                </div>
              )}
              <div className="flex gap-2 lg:col-span-3">
                <Button type="submit" size="sm" disabled={saleSaving || (!saleForm.listingId && (!saleForm.vehicle.trim() || !Number(saleForm.amount)))}>
                  {saleSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer'}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setShowSaleForm(false); setSaleForm(emptyManualSale()); setSaleEditingId(null); }}>Annuler</Button>
              </div>
            </form>
          )}
        {listingSaleEdit && (
          <form className="bg-card border border-border rounded-xl p-4 flex flex-wrap items-end gap-3"
            onSubmit={e => { e.preventDefault(); saveListingSaleEdit(); }}>
            <div className="w-full text-sm font-semibold">Corriger la vente — {listingSaleEdit.title} <span className="text-[11px] font-normal text-muted-foreground">(la correction sera inscrite au journal)</span></div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Prix de vente (XOF)</label>
              <Input type="number" min={1} value={listingSaleEdit.price}
                onChange={e => setListingSaleEdit(le => le ? { ...le, price: e.target.value } : le)} className="mt-1 w-44" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Date de vente</label>
              <Input type="date" value={listingSaleEdit.date}
                onChange={e => setListingSaleEdit(le => le ? { ...le, date: e.target.value } : le)} className="mt-1 w-44" />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saleSaving || !Number(listingSaleEdit.price)}>
                {saleSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Corriger'}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setListingSaleEdit(null)}>Annuler</Button>
            </div>
          </form>
        )}
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Véhicule</th>
                <th className="px-4 py-2.5">Modèle</th><th className="px-4 py-2.5 text-right">Prix</th>
                <th className="px-2 py-2.5 print:hidden"></th>
              </tr>
            </thead>
            <tbody>
              {salesLoading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
              ) : filteredSales.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Aucune vente sur cette période. Les véhicules marqués « vendus » apparaissent ici.</td></tr>
              ) : filteredSales.map(sl => (
                <tr key={`${sl.source}-${sl.id}`} className={`border-b border-border/50 last:border-0 ${sl.cancelledAt ? 'line-through text-muted-foreground opacity-60' : ''}`}>
                  <td className="px-4 py-2.5 whitespace-nowrap">{sl.soldAt ? String(sl.soldAt).slice(0, 10) : '—'}</td>
                  <td className="px-4 py-2.5">
                    {sl.title}
                    {sl.cancelledAt && (() => {
                      // Reason: journal entry for direct cancels; note text for listing-cancel snapshots
                      const reason = sl.cancelReason ?? (/motif : (.*?)\)/.exec(sl.note ?? '')?.[1] ?? null);
                      return (
                        <span className="ml-2 bg-red-100 text-red-700 rounded-full px-2 py-0.5 text-[10px] font-medium no-underline [text-decoration:none] inline-block cursor-help"
                          title={`Annulée le ${String(sl.cancelledAt).slice(0, 10)}${sl.cancelledByName ? ` par ${sl.cancelledByName}` : ''}${reason ? ` — motif : ${reason}` : ''} — détail dans le Journal`}>
                          annulée{reason ? ` — ${reason.length > 40 ? reason.slice(0, 40) + '…' : reason}` : ''}
                        </span>
                      );
                    })()}
                    {sl.source === 'manual' && <span className="ml-2 bg-muted rounded-full px-2 py-0.5 text-[10px] font-medium">vente directe</span>}
                    {sl.consignmentStockId != null && (
                      <span className="ml-2 bg-violet-100 text-violet-700 rounded-full px-2 py-0.5 text-[10px] font-medium no-underline [text-decoration:none] inline-block"
                        title={`Véhicule en dépôt-vente${sl.consignmentClient ? ` — propriétaire : ${sl.consignmentClient}` : ''}`}>
                        dépôt-vente{sl.consignmentClient ? ` · ${sl.consignmentClient}` : ''}
                      </span>
                    )}
                    {sl.consignmentStockId != null && !sl.cancelledAt && sl.consignmentCommission != null && (
                      sl.consignmentSettledAt ? (
                        <span className="ml-2 bg-emerald-100 text-emerald-700 rounded-full px-2 py-0.5 text-[10px] font-medium"
                          title={`Reversement au client enregistré le ${String(sl.consignmentSettledAt).slice(0, 10)} — commission conservée : ${fmtXof(sl.consignmentCommission)}`}>
                          client reversé le {String(sl.consignmentSettledAt).slice(0, 10)}
                        </span>
                      ) : (
                        <span className="ml-2 bg-amber-100 text-amber-700 rounded-full px-2 py-0.5 text-[10px] font-medium"
                          title={`Commission concession : ${fmtXof(sl.consignmentCommission)}${sl.consignmentDeclaredPrice != null && sl.consignmentDeclaredPrice !== sl.price ? ` — prix annoncé au client : ${fmtXof(sl.consignmentDeclaredPrice)}` : ''}${(sl.consignmentFeeBalance ?? 0) > 0 ? ` — frais de parc impayés déduits : ${fmtXof(sl.consignmentFeeBalance!)}` : ''} — reste à reverser au client`}>
                          à reverser : {fmtXof(Math.max(0, (sl.consignmentDeclaredPrice ?? sl.price) - sl.consignmentCommission - (sl.consignmentFeeBalance ?? 0)))}
                        </span>
                      )
                    )}
                    {sl.edited && (
                      <span className="ml-2 bg-amber-100 text-amber-700 rounded-full px-2 py-0.5 text-[10px] font-medium"
                        title={`Corrigée${sl.editedBy ? ` par ${sl.editedBy}` : ''}${sl.editedAt ? ` le ${String(sl.editedAt).slice(0, 10)}` : ''} — détail dans le Journal`}>
                        corrigée
                      </span>
                    )}
                    {!sl.cancelledAt && sl.sigStatus && (
                      sl.sigStatus === 'signed' ? (
                        <span className="ml-2 bg-emerald-100 text-emerald-700 rounded-full px-2 py-0.5 text-[10px] font-medium"
                          title={`${sl.sigDocKind === 'invoice' ? 'Facture' : 'Décharge'} signée${sl.sigBuyerName ? ` par ${sl.sigBuyerName}` : ''}${sl.sigSignedAt ? ` le ${String(sl.sigSignedAt).slice(0, 10)}` : ''}`}>
                          signée{sl.sigSignedAt ? ` le ${String(sl.sigSignedAt).slice(0, 10)}` : ''}
                        </span>
                      ) : sl.sigStatus === 'pending' ? (
                        <span className="ml-2 bg-orange-100 text-orange-700 rounded-full px-2 py-0.5 text-[10px] font-medium"
                          title={`${sl.sigDocKind === 'invoice' ? 'Facture' : 'Décharge'} envoyée pour signature${sl.sigBuyerName ? ` à ${sl.sigBuyerName}` : ''}${sl.sigCreatedAt ? ` le ${String(sl.sigCreatedAt).slice(0, 10)}` : ''} — en attente`}>
                          signature en attente
                        </span>
                      ) : (
                        <span className="ml-2 bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium"
                          title="La demande de signature a expiré — renvoyez-la depuis Documents">
                          signature expirée
                        </span>
                      )
                    )}
                    {sl.source === 'manual' && (sl.buyerName || sl.note || sl.buyerIdNumber) && (
                      <span className="block text-xs text-muted-foreground">{[sl.buyerName, sl.buyerIdNumber ? `${sl.buyerIdType || 'Pièce'} n° ${sl.buyerIdNumber}` : null, sl.amountTaxMode ? (sl.amountTaxMode === 'ht' ? 'Montant HT' : 'Montant TTC') : null, sl.note].filter(Boolean).join(' — ')}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{sl.source === 'manual' ? '' : sl.model}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    {sl.soldPrice != null && sl.soldPrice !== sl.askingPrice && (
                      <span className="block text-[11px] text-muted-foreground line-through">{fmtXof(sl.askingPrice)}</span>
                    )}
                    <span className="font-semibold text-green-600">{fmtXof(sl.price)}</span>
                    {sl.consignmentStockId != null && sl.consignmentCommission != null && !sl.cancelledAt && (
                      <span className="block text-[10px] text-violet-700">commission : {fmtXof(sl.consignmentCommission)}</span>
                    )}
                  </td>
                  <td className="px-2 py-2.5 print:hidden whitespace-nowrap text-right">
                    {saleCancelConfirmId === `${sl.source}-${sl.id}` ? (
                      <span className="inline-flex flex-wrap items-center justify-end gap-2 text-xs no-underline [text-decoration:none]">
                        <span className="font-semibold text-destructive">{sl.source === 'listing' ? 'Annuler cette vente ? L\u2019annonce sera remise en vente.' : 'Annuler cette vente ?'}</span>
                        <Input value={saleCancelReason} onChange={e => setSaleCancelReason(e.target.value)} maxLength={300} autoFocus
                          placeholder="Motif (pour le journal) *" className="h-7 w-52 text-xs" />
                        <Button type="button" size="sm" variant="destructive" className="h-7 px-2.5 text-xs" disabled={saleCancelling || !saleCancelReason.trim()}
                          onClick={() => cancelSale(sl)}>
                          {saleCancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Oui, annuler'}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="h-7 px-2.5 text-xs" disabled={saleCancelling}
                          onClick={() => { setSaleCancelConfirmId(null); setSaleCancelReason(''); }}>Non</Button>
                      </span>
                    ) : (
                      <>
                        {!sl.cancelledAt && (
                          <button onClick={() => sl.source === 'manual'
                              ? startSaleEdit(sl)
                              : (setShowSaleForm(false), setSaleEditingId(null), setSaleForm(emptyManualSale()),
                                 setListingSaleEdit({ id: sl.id, title: sl.title, price: String(sl.price), date: sl.soldAt ? String(sl.soldAt).slice(0, 10) : new Date().toISOString().slice(0, 10) }))}
                            className="text-muted-foreground hover:text-foreground p-1 mr-1" title="Corriger cette vente (inscrit au journal)">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!sl.cancelledAt && (
                          <button onClick={() => { setSaleCancelReason(''); setSaleCancelConfirmId(`${sl.source}-${sl.id}`); }}
                            className="text-muted-foreground hover:text-destructive p-1 mr-1"
                            title={sl.source === 'manual' ? 'Annuler cette vente (la ligne restera visible barrée)' : 'Annuler cette vente (l\u2019annonce sera remise en vente, la ligne restera barrée)'}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!sl.cancelledAt && sl.consignmentStockId != null && sl.consignmentCommission != null && !sl.consignmentSettledAt && (
                          <button onClick={() => settleConsignment.mutate(sl.consignmentStockId!)} disabled={settleConsignment.isPending}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline mr-2"
                            title={`Enregistrer le reversement de ${fmtXof(sl.price - sl.consignmentCommission)} au client${sl.consignmentClient ? ` ${sl.consignmentClient}` : ''} (inscrit au journal)`}>
                            {settleConsignment.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Marquer reversé'}
                          </button>
                        )}
                        {!sl.cancelledAt && (
                          <button onClick={() => openDocDialog(sl)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                            title="Générer la facture de vente et la décharge">
                            <FileText className="w-3.5 h-3.5" /> Documents
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      )}

      {docSale && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => { if (!docGenerating) { setDocSale(null); setWaSign(null); } }}>
          <div className="bg-background rounded-2xl shadow-xl w-full max-w-lg p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold">Documents de vente</h3>
                <p className="text-xs text-muted-foreground">{docSale.title} — {fmtXof(docSale.soldPrice ?? docSale.price)}</p>
              </div>
              <button onClick={() => { setDocSale(null); setWaSign(null); }} className="text-muted-foreground hover:text-foreground p-1"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Nom de l'acheteur *</label>
              <Input value={docForm.buyer} onChange={e => setDocForm(f => ({ ...f, buyer: e.target.value }))} placeholder="Nom complet" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Téléphone</label>
                <Input value={docForm.buyerPhone} onChange={e => setDocForm(f => ({ ...f, buyerPhone: e.target.value }))} placeholder="+225…" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Pièce d'identité</label>
                <select value={docForm.buyerIdType} onChange={e => setDocForm(f => ({ ...f, buyerIdType: e.target.value }))}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  <option value="">— Type de pièce —</option>
                  {['CNI', 'Passeport', 'Permis de conduire', 'Carte consulaire', 'Autre'].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">N° de la pièce</label>
                <Input value={docForm.buyerIdNumber} onChange={e => setDocForm(f => ({ ...f, buyerIdNumber: e.target.value }))} placeholder="Ex : CI00123456" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Prix de vente (FCFA)</label>
                <Input type="number" value={docForm.price} onChange={e => setDocForm(f => ({ ...f, price: e.target.value }))} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Conditions de la vente</label>
              <textarea value={docForm.conditions} onChange={e => setDocForm(f => ({ ...f, conditions: e.target.value }))}
                rows={4} className="mt-1 w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y"
                placeholder="Garantie éventuelle, modalités de paiement, réserves…" />
              <p className="text-[10px] text-muted-foreground mt-0.5">Ces conditions sont insérées dans la facture ET dans la décharge.</p>
            </div>
            <div className="space-y-1.5 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={docForm.genInvoice} onChange={e => setDocForm(f => ({ ...f, genInvoice: e.target.checked }))} /> Facture de vente</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={docForm.genConsent} onChange={e => setDocForm(f => ({ ...f, genConsent: e.target.checked }))} /> Décharge / formulaire de consentement</label>
              {docForm.genInvoice && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground pl-5">
                  <input type="checkbox" checked={docForm.recordInvoice} onChange={e => setDocForm(f => ({ ...f, recordInvoice: e.target.checked }))} /> Enregistrer aussi la facture dans la Facturation
                </label>
              )}
              <div className="pt-2 border-t border-border mt-1">
                <p className="text-[11px] font-semibold text-muted-foreground mb-1.5">Traitement des documents</p>
                <div className="flex flex-col gap-1.5 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="docSignMode" checked={docForm.signMode === 'inapp'}
                      onChange={() => { setDocForm(f => ({ ...f, signMode: 'inapp' })); setSignatures({ vendeur: null, acheteur: null }); setWaSign(null); waToastShown.current = false; }} />
                    Envoyer sur AutoMoto pour signature électronique <span className="text-[10px] text-muted-foreground">(l’acheteur a un compte)</span>
                  </label>
                  {docForm.signMode === 'inapp' && (
                    <div className="pl-5 space-y-1">
                      <input
                        type="tel"
                        value={confirmPhone}
                        onChange={e => setConfirmPhone(e.target.value)}
                        placeholder="Confirmez le numéro de l’acheteur"
                        className="w-full sm:w-64 border border-border rounded-lg px-2.5 py-1.5 text-xs bg-background"
                      />
                      {confirmDigits.length >= 8 && !phoneConfirmed && (
                        <p className="text-[10px] text-red-600">Les deux numéros ne correspondent pas — vérifiez avant d’envoyer.</p>
                      )}
                      {phoneConfirmed && buyerAccount && (
                        buyerAccount.exists ? (
                          <p className="text-[10px] text-green-700">
                            Compte AutoMoto trouvé : <span className="font-bold">{buyerAccount.name || 'Nom non renseigné'}</span>
                            {' '}— comparez ce nom avec la pièce d’identité de l’acheteur avant d’envoyer.
                          </p>
                        ) : (
                          <p className="text-[10px] text-red-600">Aucun compte AutoMoto avec ce numéro — utilisez WhatsApp ou l’impression.</p>
                        )
                      )}
                    </div>
                  )}
                  <label className="flex items-center gap-2">
                    <input type="radio" name="docSignMode" checked={docForm.signMode === 'whatsapp'}
                      onChange={() => { setDocForm(f => ({ ...f, signMode: 'whatsapp' })); setSignatures({ vendeur: null, acheteur: null }); setWaSign(null); waToastShown.current = false; }} />
                    Envoyer par WhatsApp pour signature électronique
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="docSignMode" checked={docForm.signMode === 'print'}
                      onChange={() => { setDocForm(f => ({ ...f, signMode: 'print' })); setSignatures({ vendeur: null, acheteur: null }); setWaSign(null); waToastShown.current = false; }} />
                    Imprimer et signer manuellement
                  </label>
                </div>
                {docForm.signMode !== 'print' && (
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <SignaturePad label="Signature du vendeur" onChange={d => setSignatures(sg => ({ ...sg, vendeur: d }))} />
                    {waSign?.signature ? (
                      <div className="border border-green-600/40 bg-green-50 rounded-lg p-3 flex flex-col items-start justify-center">
                        <p className="text-[11px] font-semibold text-muted-foreground mb-1">Signature de l’acheteur</p>
                        <img src={waSign.signature} alt="Signature de l’acheteur" className="h-14" />
                      </div>
                    ) : (
                      <SignaturePad label="Signature de l’acheteur" onChange={d => setSignatures(sg => ({ ...sg, acheteur: d }))} />
                    )}
                    <div className="sm:col-span-2">
                      {waSign?.signature ? (
                        <p className="text-xs text-green-600 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Signature de l’acheteur reçue — elle sera intégrée aux documents.
                        </p>
                      ) : waSign ? (
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> En attente de la signature de l’acheteur… Laissez cette fenêtre ouverte, elle s’ajoutera automatiquement.
                        </p>
                      ) : (
                        <button type="button" onClick={requestWaSignature} disabled={waCreating || (docForm.signMode === 'inapp' && (!phoneConfirmed || buyerAccount?.exists !== true))}
                          className="flex items-center gap-1.5 text-xs font-semibold text-green-700 border border-green-600/40 bg-green-50 hover:bg-green-100 rounded-lg px-3 py-1.5 disabled:opacity-50">
                          {waCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
                          {docForm.signMode === 'inapp' ? 'Envoyer la demande de signature sur AutoMoto' : 'Faire signer l’acheteur à distance via WhatsApp'}
                        </button>
                      )}
                      {!waSign && <p className="text-[10px] text-muted-foreground mt-1">{docForm.signMode === 'inapp'
                        ? 'L\u2019acheteur reçoit une notification sur son compte AutoMoto, lit le document, le signe et sa signature revient automatiquement ici.'
                        : 'Envoie le document par WhatsApp : l\u2019acheteur le lit, signe sur son téléphone et sa signature revient automatiquement ici.'}</p>}
                      {(waList?.length ?? 0) > 0 && (
                        <div className="mt-3 border-t border-border pt-2">
                          <p className="text-[11px] font-semibold text-muted-foreground mb-1">Demandes de signature récentes</p>
                          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                            {waList!.slice(0, 8).map(rq => (
                              <div key={rq.id} className="flex items-center gap-2 text-[11px]">
                                <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${rq.status === 'signed' ? 'bg-green-500' : rq.status === 'pending' ? 'bg-amber-400' : 'bg-gray-300'}`} />
                                <span className="truncate">{rq.buyerName || 'Acheteur'} · {new Date(rq.createdAt).toLocaleDateString('fr-FR')}</span>
                                <span className="text-muted-foreground shrink-0">
                                  {rq.status === 'signed' ? 'Signée' : rq.status === 'pending' ? 'En attente' : rq.status === 'cancelled' ? 'Annulée' : 'Expirée'}
                                </span>
                                {rq.status === 'pending' && (
                                  <button type="button" onClick={() => cancelWaRequest(rq.token)}
                                    className="ml-auto text-red-600 hover:underline shrink-0">Annuler</button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            {docPack && docSale && docPack.saleId === docKey(docSale) && (
              <div className="border border-border rounded-lg overflow-hidden">
                <div className="flex items-center justify-between bg-muted/60 border-b border-border px-2.5 py-1.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">Aperçu</p>
                  <div className="flex gap-1">
                    {(['invoice', 'consent'] as const).map(k => (
                      <button key={k} onClick={() => setDocPreviewKind(k)}
                        className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${docPreviewKind === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                        {k === 'invoice' ? 'Facture' : 'Décharge'}
                      </button>
                    ))}
                  </div>
                </div>
                <pre className="max-h-56 overflow-y-auto px-3 py-2.5 text-[11px] leading-5 whitespace-pre-wrap font-serif bg-background">
                  {fillTpl(composedTplOf(docPreviewKind), buildDocVars(docPack.data, ((docPack.data.invoice as { number?: string } | null)?.number) ?? (docForm.recordInvoice ? '(attribué à l\u2019impression)' : 'PROVISOIRE')))}
                </pre>
              </div>
            )}
            {archivedDocs.length > 0 && (
              <div className="border border-border rounded-lg p-2.5 space-y-1.5 bg-muted/40">
                <p className="text-[11px] font-semibold text-muted-foreground">Documents déjà générés</p>
                {archivedDocs.map(d => (
                  <div key={d.id} className="flex items-center justify-between text-xs">
                    <span>
                      {d.kind === 'invoice' ? 'Facture' : 'Décharge'}{d.number ? ` ${d.number}` : ''}
                      <span className="text-muted-foreground"> — {String(d.createdAt).slice(0, 10)}</span>
                    </span>
                    <button onClick={() => reprintArchived(d)} className="text-primary font-semibold hover:underline inline-flex items-center gap-1">
                      <Printer className="w-3 h-3" /> Réimprimer
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => { setDocSale(null); setWaSign(null); }} disabled={docGenerating}>Annuler</Button>
              <Button size="sm" onClick={generateDocs} disabled={docGenerating}>
                {docGenerating ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Printer className="w-4 h-4 mr-1.5" />} Générer et imprimer
              </Button>
            </div>
          </div>
        </div>
      )}

      {tab === 'documents' && <DocTemplatesEditor dealerId={dealerId} showVat={false} />}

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
                  {Object.entries(EXPENSE_CATEGORY_LABELS).filter(([v]) => v !== 'fournisseurs' && v !== 'platform').map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Véhicule du stock (facultatif)</label>
                <select value={form.stockId} onChange={e => setForm(f => ({ ...f, stockId: e.target.value }))}
                  className="w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background mt-1">
                  <option value="">— Aucun véhicule —</option>
                  {stockOptions.map(o => <option key={o.id} value={String(o.id)}>{stockLabel(o)}</option>)}
                </select>
                <p className="text-[10px] text-muted-foreground mt-0.5">Attribuez la dépense à un véhicule pour suivre son coût total avant la vente.</p>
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
                        <span>{e.label}
                          {e.stockId != null && stockById.get(e.stockId) && (
                            <span className="block text-[11px] text-primary font-medium">🚗 {stockLabel(stockById.get(e.stockId)!)}</span>
                          )}
                          {e.note && <span className="block text-xs text-muted-foreground">{e.note}</span>}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{fmtXof(e.amount)}</td>
                    <td className="px-2 py-2.5 print:hidden whitespace-nowrap">
                      {e.invoiceId != null ? (
                        <span className="text-[10px] text-muted-foreground italic" title="Gérée via la Facturation — modifiez ou annulez le paiement de la facture">via Facturation</span>
                      ) : (<>
                      <button onClick={() => startEdit(e)} className="text-muted-foreground hover:text-foreground p-1" aria-label="Modifier">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => { if (confirm('Supprimer cette dépense ?')) deleteExpense.mutate(e.id); }}
                        className="text-muted-foreground hover:text-destructive p-1" aria-label="Supprimer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                      </>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-4">
          <div className="flex gap-1.5 print:hidden">
            {([['issued', 'Émises — à encaisser'], ['received', 'Reçues — à payer']] as const).map(([dir, label]) => (
              <button key={dir} onClick={() => { setInvDirection(dir); setShowInvForm(false); setInvEditingId(null); }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                  invDirection === dir ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:text-foreground'
                }`}>
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-card border border-border rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-green-600" />{invDirection === 'received' ? 'Payé' : 'Encaissé'}</p>
              <p className="text-lg font-bold text-green-600 mt-1">{fmtXof(billTotals.paid)}</p>
            </div>
            <div className="bg-card border border-border rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-amber-600" />En attente</p>
              <p className="text-lg font-bold mt-1">{fmtXof(billTotals.pending)}</p>
            </div>
            <div className="bg-card border border-border rounded-xl p-3.5">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-red-600" />En retard</p>
              <p className={`text-lg font-bold mt-1 ${billTotals.overdue > 0 ? 'text-red-600' : ''}`}>{fmtXof(billTotals.overdue)}</p>
            </div>
          </div>

          {invDirection === 'received' && (
            <p className="text-xs text-muted-foreground print:hidden">
              Marquer une facture « Payée » crée automatiquement la dépense correspondante dans l'onglet Dépenses (verrouillée, catégorie Factures fournisseurs) — ne la ressaisissez pas. Un rappel vous est envoyé 3 jours avant l'échéance.
            </p>
          )}
          <div className="flex justify-end print:hidden">
            <Button size="sm" onClick={() => { setShowInvForm(v => !v); setInvEditingId(null); setInvForm(emptyInvForm()); setInvAttachment(''); }}>
              <Plus className="w-4 h-4 mr-1.5" />Nouvelle facture
            </Button>
          </div>

          {showInvForm && (
            <div className="bg-card border border-border rounded-xl p-4 print:hidden">
              <p className="text-sm font-semibold mb-3 flex items-center gap-2"><FileText className="w-4 h-4 text-accent" />{invEditingId != null ? 'Modifier la facture' : invDirection === 'received' ? 'Nouvelle facture fournisseur (à payer)' : 'Nouvelle facture client (à encaisser)'}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">{invDirection === 'received' ? 'Fournisseur *' : 'Client *'}</label>
                  <Input value={invForm.customerName} onChange={e => setInvForm(f => ({ ...f, customerName: e.target.value }))} placeholder={invDirection === 'received' ? 'Nom du fournisseur' : 'Nom du client'} className="mt-1" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Téléphone (facultatif)</label>
                  <Input value={invForm.customerPhone} onChange={e => setInvForm(f => ({ ...f, customerPhone: e.target.value }))} placeholder="+225…" className="mt-1" />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Objet *</label>
                  <Input value={invForm.label} onChange={e => setInvForm(f => ({ ...f, label: e.target.value }))} placeholder="Ex. : Acompte Toyota Corolla 2021" className="mt-1" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Montant (FCFA) *</label>
                  <Input type="number" min={1} value={invForm.amount} onChange={e => setInvForm(f => ({ ...f, amount: e.target.value }))} placeholder="0" className="mt-1" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">Émise le</label>
                    <Input type="date" value={invForm.issueDate} onChange={e => setInvForm(f => ({ ...f, issueDate: e.target.value }))} className="mt-1" />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">Échéance</label>
                    <Input type="date" value={invForm.dueDate} onChange={e => setInvForm(f => ({ ...f, dueDate: e.target.value }))} className="mt-1" />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Note (facultatif)</label>
                  <Input value={invForm.note} onChange={e => setInvForm(f => ({ ...f, note: e.target.value }))} placeholder="Conditions, référence…" className="mt-1" />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Pièce jointe (photo de la facture, facultatif)</label>
                  <div className="flex items-center gap-2 mt-1">
                    {invAttachment ? (
                      <>
                        <a href={invAttachment} target="_blank" rel="noreferrer">
                          <img src={invAttachment} alt="Facture" className="w-10 h-10 rounded-lg object-cover border border-border" />
                        </a>
                        <button type="button" onClick={() => setInvAttachment('')}
                          className="text-muted-foreground hover:text-destructive p-1" aria-label="Retirer la pièce jointe">
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <label className="inline-flex items-center gap-1.5 text-xs border border-border rounded-lg px-3 py-2 cursor-pointer hover:bg-muted transition-colors">
                        {uploadingInvAtt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                        {uploadingInvAtt ? 'Envoi…' : 'Joindre une photo'}
                        <input type="file" accept="image/*" className="hidden" disabled={uploadingInvAtt}
                          onChange={async ev => {
                            const file = ev.target.files?.[0];
                            ev.target.value = '';
                            if (!file) return;
                            setUploadingInvAtt(true);
                            try {
                              setInvAttachment(await uploadReceiptImage(file));
                            } catch { toast({ title: 'Échec de l\u2019envoi', variant: 'destructive' }); }
                            setUploadingInvAtt(false);
                          }} />
                      </label>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <Button size="sm" onClick={saveInvoice} disabled={invSaving}>
                  {invSaving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                  {invEditingId != null ? 'Enregistrer' : 'Créer la facture'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setShowInvForm(false); setInvEditingId(null); setInvForm(emptyInvForm()); setInvAttachment(''); }}>Annuler</Button>
              </div>
            </div>
          )}

          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5">N°</th><th className="px-4 py-2.5">{invDirection === 'received' ? 'Fournisseur' : 'Client'}</th>
                  <th className="px-4 py-2.5">Objet</th><th className="px-4 py-2.5 text-right">Montant</th>
                  <th className="px-4 py-2.5">Émise</th><th className="px-4 py-2.5">Échéance</th>
                  <th className="px-4 py-2.5">Statut</th><th className="px-4 py-2.5 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody>
                {billLoading ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
                ) : filteredBilling.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">{invDirection === 'received' ? 'Aucune facture fournisseur sur cette période. Enregistrez celles que vous devez payer.' : 'Aucune facture client sur cette période. Créez votre première facture.'}</td></tr>
                ) : filteredBilling.map(inv => {
                  const st = invStatus(inv);
                  return (
                    <tr key={inv.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs">{inv.number}</td>
                      <td className="px-4 py-2.5">
                        {inv.customerName}
                        {inv.customerPhone && <span className="block text-xs text-muted-foreground">{inv.customerPhone}</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1.5">{inv.label}
                          {inv.attachmentUrl && (
                            <a href={inv.attachmentUrl} target="_blank" rel="noreferrer" title="Voir la pièce jointe">
                              <img src={inv.attachmentUrl} alt="Pièce jointe" className="w-7 h-7 rounded object-cover border border-border" />
                            </a>
                          )}
                        </span>
                        {inv.note && <span className="block text-xs text-muted-foreground">{inv.note}</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">{fmtXof(inv.amount)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{inv.issueDate}</td>
                      <td className={`px-4 py-2.5 whitespace-nowrap ${st === 'overdue' ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>{inv.dueDate}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {st === 'paid' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5 bg-green-100 text-green-700"><CheckCircle2 className="w-3 h-3" />{inv.direction === 'received' ? 'Payée' : 'Encaissée'}{inv.paidAt ? ` le ${new Date(inv.paidAt).toLocaleDateString('fr-FR')}` : ''}</span>
                        ) : st === 'overdue' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5 bg-red-100 text-red-700"><AlertTriangle className="w-3 h-3" />En retard</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5 bg-amber-100 text-amber-700"><Clock className="w-3 h-3" />En attente</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap print:hidden">
                        {inv.status !== 'paid' ? (
                          <button onClick={() => setInvoiceStatus(inv, 'paid')} title={inv.direction === 'received' ? 'Marquer payée' : 'Marquer encaissée'}
                            className="text-xs px-2 py-1 rounded-lg border border-green-600 text-green-700 hover:bg-green-50 transition-colors mr-1.5">
                            {inv.direction === 'received' ? 'Payée ✓' : 'Encaissée ✓'}
                          </button>
                        ) : (
                          <button onClick={() => setInvoiceStatus(inv, 'pending')} title="Repasser en attente"
                            className="text-xs px-2 py-1 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors mr-1.5">
                            {inv.direction === 'received' ? 'Annuler le paiement' : "Annuler l'encaissement"}
                          </button>
                        )}
                        <button onClick={() => { setInvEditingId(inv.id); setInvForm({ customerName: inv.customerName, customerPhone: inv.customerPhone ?? '', label: inv.label, amount: String(inv.amount), issueDate: inv.issueDate, dueDate: inv.dueDate, note: inv.note ?? '' }); setInvAttachment(inv.attachmentUrl ?? ''); setShowInvForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                          className="text-muted-foreground hover:text-foreground p-1" aria-label="Modifier"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteInvoice(inv)}
                          className="text-muted-foreground hover:text-destructive p-1" aria-label="Supprimer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </td>
                    </tr>
                  );
                })}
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
