import React from 'react';
import { customFetch } from '@workspace/api-client-react';

// ── Shared helpers for the Accounts & Reporting panels ────────────────────────

export type RangePreset = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

export interface DateRange { start: string; end: string; }

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function presetRange(preset: Exclude<RangePreset, 'custom'>): DateRange {
  const now = new Date();
  const end = iso(now);
  const s = new Date(now);
  switch (preset) {
    case 'day':     return { start: end, end };
    case 'week':    s.setDate(s.getDate() - 6); return { start: iso(s), end };
    case 'month':   s.setDate(1); return { start: iso(s), end };
    case 'quarter': s.setMonth(Math.floor(s.getMonth() / 3) * 3, 1); return { start: iso(s), end };
    case 'year':    s.setMonth(0, 1); return { start: iso(s), end };
  }
}

export const fmtXof = (n: number) =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n) + ' FCFA';

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'day',     label: 'Jour' },
  { id: 'week',    label: 'Semaine' },
  { id: 'month',   label: 'Mois' },
  { id: 'quarter', label: 'Trimestre' },
  { id: 'year',    label: 'Année' },
  { id: 'custom',  label: 'Personnalisé' },
];

export function DateRangeBar({ preset, range, onChange }: {
  preset: RangePreset;
  range: DateRange;
  onChange: (preset: RangePreset, range: DateRange) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex flex-wrap gap-1.5 bg-muted rounded-xl p-1">
        {PRESETS.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id, p.id === 'custom' ? range : presetRange(p.id))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              preset === p.id ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="flex items-center gap-2">
          <input type="date" value={range.start} max={range.end}
            onChange={e => onChange('custom', { ...range, start: e.target.value })}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-background" />
          <span className="text-xs text-muted-foreground">→</span>
          <input type="date" value={range.end} min={range.start}
            onChange={e => onChange('custom', { ...range, end: e.target.value })}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-background" />
        </div>
      )}
    </div>
  );
}

/** Client-side CSV download of an array of records. */
export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v);
    // Neutralize spreadsheet formula injection (=, +, -, @ at cell start)
    if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + [headers.map(esc).join(';'), ...rows.map(r => r.map(esc).join(';'))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  vehicles:    'Véhicules',
  parts:       'Pièces',
  paint:       'Peinture',
  servicing:   'Entretien',
  rent:        'Loyer',
  cleaning:    'Nettoyage',
  paper:       'Papier / Admin',
  wages:       'Salaires',
  commissions: 'Commissions',
  fournisseurs: 'Factures fournisseurs',
  other:       'Autre',
  platform:    'Achats plateforme',
};

export const PAYMENT_TYPE_LABELS: Record<string, string> = {
  listing_fee:      'Frais de publication',
  sponsored_banner: 'Bannière sponsorisée',
  top_category:     'Top catégorie',
  both_boosts:      'Pack boosts',
  dealer_radius:    'Rayon concessionnaire',
  inspection_fee:   'Frais d\u2019inspection',
};

/** Upload an image via object storage; returns the /api/storage path. */
export async function uploadReceiptImage(file: File): Promise<string> {
  const { uploadURL, objectPath } = await customFetch<{ uploadURL: string; objectPath: string }>(
    '/api/storage/uploads/request-url',
    { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }) },
  );
  const putRes = await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
  if (!putRes.ok) throw new Error('upload failed');
  return `/api/storage${objectPath}`;
}
