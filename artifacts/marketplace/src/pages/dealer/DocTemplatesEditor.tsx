import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Pencil, Upload, X, Eye } from 'lucide-react';
import { DocTemplate, TplStruct, parseTpl, DEFAULT_STRUCT, composeStruct } from './docTemplates';

/**
 * Global sale-document settings: the two document templates (invoice + consent
 * form) and the VAT rate used to compute the TTC / TVA / HT breakdown.
 * Rendered both in Comptes → Documents and in Paramètres → Génération de documents.
 */
export default function DocTemplatesEditor({ dealerId, showVat = true }: { dealerId: number; showVat?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: docTemplates = [] } = useQuery<DocTemplate[]>({
    queryKey: ['dealer-doc-templates', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/doc-templates`),
    staleTime: 60_000,
  });
  const structOf = (kind: 'invoice' | 'consent'): TplStruct | null => {
    const tpl = docTemplates.find(t => t.kind === kind);
    if (tpl?.isCustom) return parseTpl(tpl.body); // null → legacy raw text
    return DEFAULT_STRUCT[kind];
  };

  const [tplDrafts, setTplDrafts] = useState<Record<string, string>>({});
  const [tplStructDrafts, setTplStructDrafts] = useState<Partial<Record<'invoice' | 'consent', TplStruct>>>({});
  const [savingTpl, setSavingTpl] = useState<string | null>(null);
  const saveTemplate = async (kind: 'invoice' | 'consent', body: string | null) => {
    setSavingTpl(kind);
    try {
      await customFetch(`/api/dealers/${dealerId}/doc-templates/${kind}`, { method: 'PUT', body: JSON.stringify({ body }) });
      toast({ title: body === null ? 'Modèle réinitialisé' : 'Modèle enregistré ✓' });
      setTplDrafts(d => { const n = { ...d }; delete n[kind]; return n; });
      qc.invalidateQueries({ queryKey: ['dealer-doc-templates', dealerId] });
    } catch { toast({ title: 'Échec de l\u2019enregistrement du modèle', variant: 'destructive' }); }
    setSavingTpl(null);
  };
  const saveStructTemplate = async (kind: 'invoice' | 'consent', st: TplStruct) => {
    await saveTemplate(kind, JSON.stringify(st));
    setTplStructDrafts(d => { const n = { ...d }; delete n[kind]; return n; });
  };

  // ── VAT rate (used for the {{prix_detail}} TTC / TVA / HT block) ──
  const { data: acctSettings } = useQuery<{ vatRate: number }>({
    queryKey: ['dealer-acct-settings', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/accounting/settings`),
    staleTime: 60_000,
  });
  const [vatEditing, setVatEditing] = useState(false);
  const [vatDraft, setVatDraft] = useState('');
  const [vatSaving, setVatSaving] = useState(false);
  const saveVatRate = async () => {
    const v = Number(vatDraft);
    if (!Number.isInteger(v) || v < 0 || v > 50) { toast({ title: 'Taux invalide (0 à 50 %)', variant: 'destructive' }); return; }
    setVatSaving(true);
    try {
      await customFetch(`/api/dealers/${dealerId}/accounting/settings`, { method: 'PUT', body: JSON.stringify({ vatRate: v }) });
      toast({ title: 'Taux de TVA enregistré ✓' });
      setVatEditing(false);
      qc.invalidateQueries({ queryKey: ['dealer-acct-settings', dealerId] });
      qc.invalidateQueries({ queryKey: ['dealer-sales', dealerId] });
    } catch { toast({ title: 'Échec de l\u2019enregistrement', variant: 'destructive' }); }
    setVatSaving(false);
  };

  // ── Company header (logo + coordonnées shown on every document) ──
  interface DealerHeader { id: number; name: string | null; logoUrl: string | null; address: string | null; city: string | null; phone: string | null; }
  const { data: dealerRow } = useQuery<DealerHeader>({
    queryKey: ['dealer-doc-header', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}`),
    staleTime: 60_000,
  });
  const [hdrDraft, setHdrDraft] = useState<{ name: string; address: string; city: string; phone: string } | null>(null);
  const hdr = hdrDraft ?? {
    name: dealerRow?.name ?? '', address: dealerRow?.address ?? '',
    city: dealerRow?.city ?? '', phone: dealerRow?.phone ?? '',
  };
  const hdrDirty = hdrDraft !== null && JSON.stringify(hdrDraft) !== JSON.stringify({
    name: dealerRow?.name ?? '', address: dealerRow?.address ?? '', city: dealerRow?.city ?? '', phone: dealerRow?.phone ?? '',
  });
  const [hdrSaving, setHdrSaving] = useState(false);
  const patchDealer = async (data: Record<string, unknown>, okMsg: string) => {
    try {
      await customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify(data) });
      toast({ title: okMsg });
      qc.invalidateQueries({ queryKey: ['dealer-doc-header', dealerId] });
      return true;
    } catch { toast({ title: 'Échec de l\u2019enregistrement', variant: 'destructive' }); return false; }
  };
  const saveHeader = async () => {
    if (!hdr.name.trim()) { toast({ title: 'Le nom de la concession est requis', variant: 'destructive' }); return; }
    setHdrSaving(true);
    const ok = await patchDealer({
      name: hdr.name.trim(), address: hdr.address.trim() || null,
      city: hdr.city.trim() || null, phone: hdr.phone.trim() || null,
    }, 'Coordonnées enregistrées ✓');
    if (ok) setHdrDraft(null);
    setHdrSaving(false);
  };
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const uploadLogo = async (file: File) => {
    if (!file.type.startsWith('image/')) { toast({ title: 'Choisissez une image', variant: 'destructive' }); return; }
    if (file.size > 5 * 1024 * 1024) { toast({ title: 'Image trop lourde (max 5 Mo)', variant: 'destructive' }); return; }
    setLogoUploading(true);
    try {
      const { uploadURL, objectPath } = await customFetch<{ uploadURL: string; objectPath: string }>(
        '/api/storage/uploads/request-url',
        { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }) });
      const put = await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
      if (!put.ok) throw new Error('upload failed');
      await patchDealer({ logoUrl: `/api/storage${objectPath}` }, 'Logo enregistré ✓');
    } catch { toast({ title: 'Échec de l\u2019envoi du logo', variant: 'destructive' }); }
    setLogoUploading(false);
  };

  // ── Live preview (uses current drafts, sample buyer/vehicle data) ──
  const [previewKind, setPreviewKind] = useState<'invoice' | 'consent'>('invoice');
  const previewText = (() => {
    const st = tplStructDrafts[previewKind] ?? structOf(previewKind);
    const tpl = st ? composeStruct(st, previewKind)
      : (tplDrafts[previewKind] ?? docTemplates.find(t => t.kind === previewKind)?.body ?? '');
    const rate = acctSettings?.vatRate ?? 18;
    const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
    const ttc = 8_500_000;
    const ht = Math.round(ttc / (1 + rate / 100));
    const vars: Record<string, string> = {
      numero: 'FAC-' + new Date().getFullYear() + '-0001',
      concession: hdr.name || 'Votre concession',
      concession_adresse: [hdr.address, hdr.city].filter(Boolean).join(', ') || '________',
      date: new Date().toLocaleDateString('fr-FR'),
      acheteur: 'Aya Kouassi',
      acheteur_tel: '+225 07 00 00 00 00',
      vehicule: 'Toyota Corolla 2018',
      plaque: 'AA-123-BB',
      vin: 'JTDBR32E720123456',
      annee: '2018',
      couleur: 'Gris métallisé',
      kilometrage: fmt(85000),
      prix: fmt(ttc),
      piece: 'CNI n° CI00123456',
      prix_ht: fmt(ht),
      tva: fmt(ttc - ht),
      prix_detail: rate === 0 ? `PRIX DE VENTE : ${fmt(ttc)} FCFA`
        : `PRIX DE VENTE TTC : ${fmt(ttc)} FCFA\ndont TVA (${rate} %) : ${fmt(ttc - ht)} FCFA — Prix HT : ${fmt(ht)} FCFA`,
      conditions: (tplStructDrafts.invoice ?? structOf('invoice'))?.conditions?.trim() || 'Aucune condition particulière.',
    };
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '________');
  })();

  return (
    <div className="space-y-4">
      <div className="bg-muted/60 border border-border rounded-xl p-3 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground mb-1">Modèles de documents de vente</p>
        <p>Personnalisez la facture de vente et la décharge / formulaire de consentement générés depuis l'onglet Ventes. Les informations de la concession, du client et du véhicule sont insérées automatiquement — vous ne rédigez que les textes ci-dessous. Astuce : vous pouvez utiliser des champs comme <span className="font-mono">{'{{acheteur}}'}</span>, <span className="font-mono">{'{{date}}'}</span> ou <span className="font-mono">{'{{concession}}'}</span> dans vos textes. Pour la facture, <span className="font-mono">{'{{prix_detail}}'}</span> insère le détail TTC / TVA / HT (selon votre taux de TVA), et <span className="font-mono">{'{{prix_ht}}'}</span> / <span className="font-mono">{'{{tva}}'}</span> sont aussi disponibles.</p>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold">En-tête des documents</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">Logo et coordonnées de la concession imprimés en tête de chaque facture et décharge.</p>
        </div>
        <div className="flex items-center gap-3">
          {dealerRow?.logoUrl ? (
            <img src={dealerRow.logoUrl} alt="Logo" className="w-14 h-14 rounded-lg object-contain border border-border bg-background" />
          ) : (
            <div className="w-14 h-14 rounded-lg border border-dashed border-border flex items-center justify-center text-[10px] text-muted-foreground text-center px-1">Aucun logo</div>
          )}
          <input ref={logoInputRef} type="file" accept="image/*" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ''; }} />
          <Button size="sm" variant="outline" onClick={() => logoInputRef.current?.click()} disabled={logoUploading}>
            {logoUploading ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1.5" />}
            {dealerRow?.logoUrl ? 'Changer le logo' : 'Ajouter un logo'}
          </Button>
          {dealerRow?.logoUrl && (
            <Button size="sm" variant="ghost" onClick={() => patchDealer({ logoUrl: null }, 'Logo retiré')} disabled={logoUploading}>
              <X className="w-3.5 h-3.5 mr-1" /> Retirer
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground">Nom de la concession</label>
            <Input value={hdr.name} onChange={e => setHdrDraft({ ...hdr, name: e.target.value })} className="mt-1" />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground">Téléphone</label>
            <Input value={hdr.phone} onChange={e => setHdrDraft({ ...hdr, phone: e.target.value })} className="mt-1" inputMode="tel" />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground">Adresse</label>
            <Input value={hdr.address} onChange={e => setHdrDraft({ ...hdr, address: e.target.value })} className="mt-1" />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground">Ville</label>
            <Input value={hdr.city} onChange={e => setHdrDraft({ ...hdr, city: e.target.value })} className="mt-1" />
          </div>
        </div>
        <Button size="sm" onClick={saveHeader} disabled={hdrSaving || !hdrDirty}>
          {hdrSaving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : null} Enregistrer les coordonnées
        </Button>
      </div>

      {showVat && (
        <div className="bg-card border border-border rounded-xl p-4 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[200px]">
            <h3 className="text-sm font-bold">Taux de TVA</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">Utilisé pour le détail TTC / TVA / HT sur les factures et le résumé des ventes.</p>
          </div>
          {vatEditing ? (
            <div className="flex items-center gap-2">
              <Input value={vatDraft} onChange={e => setVatDraft(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-20 text-right" inputMode="numeric" autoFocus />
              <span className="text-sm">%</span>
              <Button size="sm" onClick={saveVatRate} disabled={vatSaving}>
                {vatSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'OK'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setVatEditing(false)} disabled={vatSaving}>Annuler</Button>
            </div>
          ) : (
            <button onClick={() => { setVatDraft(String(acctSettings?.vatRate ?? 18)); setVatEditing(true); }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              {acctSettings?.vatRate ?? 18} % <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {(['invoice', 'consent'] as const).map(kind => {
        const tpl = docTemplates.find(t => t.kind === kind);
        const saved = structOf(kind);
        // Legacy free-text custom template → raw editor fallback
        if (tpl?.isCustom && !saved) {
          const draft = tplDrafts[kind] ?? tpl.body;
          const dirty = tplDrafts[kind] !== undefined && tplDrafts[kind] !== tpl.body;
          return (
            <div key={kind} className="bg-card border border-border rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">{kind === 'invoice' ? 'Facture de vente' : 'Décharge / formulaire de consentement'}</h3>
                <span className="text-[10px] text-muted-foreground">Modèle personnalisé (texte libre)</span>
              </div>
              <textarea value={draft} onChange={e => setTplDrafts(d => ({ ...d, [kind]: e.target.value }))}
                rows={14} className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-background resize-y leading-5" />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => saveTemplate(kind, draft)} disabled={savingTpl === kind || !dirty}>Enregistrer</Button>
                <Button size="sm" variant="outline" onClick={() => saveTemplate(kind, null)} disabled={savingTpl === kind}>Rétablir le modèle par défaut</Button>
              </div>
            </div>
          );
        }
        const st = tplStructDrafts[kind] ?? saved ?? DEFAULT_STRUCT[kind];
        const setSt = (patch: Partial<TplStruct>) => setTplStructDrafts(d => ({ ...d, [kind]: { ...st, ...patch } }));
        const dirty = tplStructDrafts[kind] !== undefined && JSON.stringify(tplStructDrafts[kind]) !== JSON.stringify(saved ?? DEFAULT_STRUCT[kind]);
        return (
          <div key={kind} className="bg-card border border-border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{kind === 'invoice' ? 'Facture de vente' : 'Décharge / formulaire de consentement'}</h3>
              <span className="text-[10px] text-muted-foreground">{tpl?.isCustom ? 'Modèle personnalisé' : 'Modèle par défaut'}</span>
            </div>
            <div className="bg-muted/50 border border-dashed border-border rounded-lg p-2.5 text-[11px] text-muted-foreground">
              Remplis automatiquement à la génération : <span className="font-medium text-foreground">votre concession</span> (nom, adresse, logo en en-tête),
              le <span className="font-medium text-foreground">client</span>, le <span className="font-medium text-foreground">véhicule</span> (désignation, plaque, VIN, année, couleur, kilométrage),
              le <span className="font-medium text-foreground">prix</span>, la <span className="font-medium text-foreground">date</span>{kind === 'invoice' ? <> et le <span className="font-medium text-foreground">n° de facture</span></> : null}.
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Titre du document</label>
              <Input value={st.title} onChange={e => setSt({ title: e.target.value })} className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">{kind === 'invoice' ? 'Texte complémentaire (facultatif)' : 'Déclaration de l\u2019acheteur'}</label>
              <textarea value={st.intro} onChange={e => setSt({ intro: e.target.value })}
                rows={kind === 'invoice' ? 3 : 7} className="mt-1 w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y"
                placeholder={kind === 'invoice' ? 'Ex : garantie, mentions légales de la concession…' : ''} />
            </div>
            {kind === 'invoice' && (
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">Conditions de vente par défaut</label>
                <textarea value={st.conditions} onChange={e => setSt({ conditions: e.target.value })}
                  rows={2} className="mt-1 w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y" />
                <p className="text-[10px] text-muted-foreground mt-0.5">Pré-remplit le champ « Conditions » à chaque génération ; modifiable vente par vente.</p>
              </div>
            )}
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Bloc signatures</label>
              <textarea value={st.signature} onChange={e => setSt({ signature: e.target.value })}
                rows={3} className="mt-1 w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-background resize-y" />
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => saveStructTemplate(kind, st)} disabled={savingTpl === kind || !dirty}>
                {savingTpl === kind ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : null} Enregistrer
              </Button>
              {tpl?.isCustom && (
                <Button size="sm" variant="outline" onClick={() => { saveTemplate(kind, null); setTplStructDrafts(d => { const n = { ...d }; delete n[kind]; return n; }); }} disabled={savingTpl === kind}>
                  Rétablir le modèle par défaut
                </Button>
              )}
            </div>
          </div>
        );
      })}

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold flex items-center gap-1.5"><Eye className="w-4 h-4 text-muted-foreground" /> Aperçu</h3>
          <div className="flex rounded-lg border border-border overflow-hidden text-xs">
            {(['invoice', 'consent'] as const).map(k => (
              <button key={k} onClick={() => setPreviewKind(k)}
                className={`px-3 py-1.5 font-semibold ${previewKind === k ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}>
                {k === 'invoice' ? 'Facture' : 'Décharge'}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">Exemple avec des données fictives — vos modifications ci-dessus (même non enregistrées) sont reflétées ici.</p>
        <div className="border border-border rounded-lg bg-background p-4 max-h-96 overflow-y-auto">
          <div className="flex items-center gap-3 border-b border-border pb-3 mb-3">
            {dealerRow?.logoUrl && <img src={dealerRow.logoUrl} alt="" className="w-10 h-10 object-contain" />}
            <div>
              <p className="text-sm font-bold">{hdr.name || 'Votre concession'}</p>
              <p className="text-[11px] text-muted-foreground">{[hdr.address, hdr.city].filter(Boolean).join(', ')}{hdr.phone ? ` — ${hdr.phone}` : ''}</p>
            </div>
          </div>
          <pre className="whitespace-pre-wrap font-serif text-xs leading-5">{previewText}</pre>
        </div>
      </div>
    </div>
  );
}
