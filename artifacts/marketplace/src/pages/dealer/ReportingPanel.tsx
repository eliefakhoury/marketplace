import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Loader2, Printer, TrendingUp, Brain, BarChart3 } from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import {
  DateRangeBar, presetRange, fmtXof,
  EXPENSE_CATEGORY_LABELS, PAYMENT_TYPE_LABELS,
  type RangePreset, type DateRange,
} from './DealerFinanceShared';

interface Summary {
  kpis: {
    totalRevenue: number; vehiclesSold: number; totalExpenses: number; platformSpend: number;
    profit: number; profitMarginPct: number | null; overheadBurnPerDay: number;
    bookings: number; leads: number;
  };
  platformSpendByType: Record<string, number>;
  revenueByVehicleCategory: Record<string, number>;
  expensesByCategory: Record<string, number>;
  byMonth: { month: string; revenue: number; expenses: number; profit: number }[];
  byHour: { hour: number; count: number }[];
  byWeekday: { weekday: number; count: number }[];
}
interface AiReport { cashflowForecast: string; optimization: string; healthScore: number | null; }

const WEEKDAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const VEHICLE_LABELS: Record<string, string> = { car: 'Voitures', van: 'Utilitaires', motorbike: 'Motos', ev: 'Électriques', autre: 'Autre' };

export default function ReportingPanel({ dealerId }: { dealerId: number }) {
  const [preset, setPreset] = useState<RangePreset>('month');
  const [range, setRange] = useState<DateRange>(() => presetRange('month'));
  const qs = `?startDate=${range.start}&endDate=${range.end}`;

  const { data: sum, isLoading } = useQuery<Summary>({
    queryKey: ['dealer-reporting', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/reporting/summary${qs}`),
    enabled: !!dealerId,
  });

  const { data: ai, isLoading: aiLoading, isError: aiError } = useQuery<AiReport>({
    queryKey: ['dealer-reporting-ai', dealerId, range.start, range.end],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/reporting/ai${qs}`),
    enabled: !!dealerId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const k = sum?.kpis;
  const topDriver = sum ? (Object.entries(sum.revenueByVehicleCategory).sort((a, b) => b[1] - a[1])[0] ?? null) : null;

  const kpiCards: { label: string; value: string; sub?: string }[] = k ? [
    { label: 'Revenus (ventes)', value: fmtXof(k.totalRevenue), sub: `${k.vehiclesSold} véhicule${k.vehiclesSold > 1 ? 's' : ''} vendu${k.vehiclesSold > 1 ? 's' : ''}` },
    { label: 'Dépenses', value: fmtXof(k.totalExpenses), sub: `dont plateforme ${fmtXof(k.platformSpend)}` },
    { label: 'Résultat', value: fmtXof(k.profit), sub: k.profitMarginPct != null ? `Marge ${k.profitMarginPct}%` : undefined },
    { label: 'Charges / jour', value: fmtXof(k.overheadBurnPerDay) },
    { label: 'Rendez-vous', value: String(k.bookings) },
    { label: 'Leads', value: String(k.leads) },
  ] : [];

  return (
    <div className="space-y-5 print:space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2"><BarChart3 className="w-5 h-5 text-accent" />Finances & Rapports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Tableau de bord exécutif en lecture seule — période {range.start} → {range.end}.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => window.print()} className="print:hidden">
          <Printer className="w-4 h-4 mr-2" />Exporter le rapport
        </Button>
      </div>

      <DateRangeBar preset={preset} range={range} onChange={(p, r) => { setPreset(p); setRange(r); }} />

      {isLoading ? (
        <div className="py-16 text-center text-muted-foreground"><Loader2 className="w-6 h-6 animate-spin inline" /></div>
      ) : !sum ? (
        <p className="text-sm text-muted-foreground py-8">Impossible de charger les données.</p>
      ) : (
        <>
          {/* ── KPI cards ── */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {kpiCards.map(c => (
              <div key={c.label} className="bg-card border border-border rounded-xl p-3.5">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">{c.label}</p>
                <p className="text-lg font-bold mt-0.5 truncate">{c.value}</p>
                {c.sub && <p className="text-[11px] text-muted-foreground">{c.sub}</p>}
              </div>
            ))}
          </div>

          {topDriver && (
            <div className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
              <TrendingUp className="w-5 h-5 text-accent flex-shrink-0" />
              <p className="text-sm"><span className="font-semibold">Premier levier de revenus :</span> {VEHICLE_LABELS[topDriver[0]] ?? topDriver[0]} — {fmtXof(topDriver[1])}</p>
            </div>
          )}

          {/* ── Charts ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold mb-3">Évolution mensuelle</h3>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={sum.byMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={70} />
                  <Tooltip formatter={(v: number) => fmtXof(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="revenue" name="Revenus" stroke="#16a34a" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="expenses" name="Dépenses" stroke="#e11d48" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="profit" name="Résultat" stroke="#2563eb" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold mb-3">Dépenses par catégorie</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={Object.entries(sum.expensesByCategory).map(([cat, v]) => ({ name: EXPENSE_CATEGORY_LABELS[cat] ?? cat, montant: v }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 11 }} width={70} />
                  <Tooltip formatter={(v: number) => fmtXof(v)} />
                  <Bar dataKey="montant" name="Montant" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold mb-3">Heures d'affluence (RDV + leads)</h3>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={sum.byHour.map(h => ({ name: `${h.hour}h`, activité: h.count }))}>
                  <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={2} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={30} />
                  <Tooltip />
                  <Bar dataKey="activité" fill="#2563eb" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold mb-3">Jours les plus actifs</h3>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={sum.byWeekday.map(d => ({ name: WEEKDAYS[d.weekday], activité: d.count }))}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={30} />
                  <Tooltip />
                  <Bar dataKey="activité" fill="#9333ea" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ── Revenue per vehicle category ── */}
          {Object.keys(sum.revenueByVehicleCategory).length > 0 && (
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold mb-3">Ventes par catégorie de véhicule</h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {Object.entries(sum.revenueByVehicleCategory).map(([cat, v]) => (
                  <div key={cat} className="bg-muted rounded-lg p-3">
                    <p className="text-xs text-muted-foreground">{VEHICLE_LABELS[cat] ?? cat}</p>
                    <p className="font-bold text-sm mt-0.5">{fmtXof(v)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── AI Prediction Core ── */}
          <div className="bg-card border border-border rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><Brain className="w-4 h-4 text-accent" />Analyse & prévisions IA</h3>
            {aiLoading ? (
              <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Analyse de la période en cours…</p>
            ) : aiError || !ai ? (
              <p className="text-sm text-muted-foreground">Analyse IA indisponible pour le moment.</p>
            ) : (
              <>
                {ai.healthScore != null && (
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${ai.healthScore}%`, background: ai.healthScore >= 60 ? '#16a34a' : ai.healthScore >= 35 ? '#f59e0b' : '#e11d48' }} />
                    </div>
                    <span className="text-sm font-bold">{ai.healthScore}/100</span>
                  </div>
                )}
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold mb-1">Prévision de trésorerie</p>
                  <p className="text-sm leading-relaxed">{ai.cashflowForecast}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold mb-1">Optimisations recommandées</p>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{ai.optimization}</p>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
