import React, { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import {
  useAdminGetReports,
  useAdminUpdateReportStatus,
  useAdminUpdateUser,
  useAdminGetBoosts,
  useAdminApproveBoost,
  useAdminRejectBoost,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  Shield, Flag, Ban, CheckCircle, XCircle, User,
  Zap, Star, TrendingUp, Clock, CheckCircle2,
} from 'lucide-react';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';
type AdminTab = 'boosts' | 'reports';

const PROVIDER_LABELS: Record<string, string> = {
  wave:         'Wave',
  orange_money: 'Orange Money',
  mtn_momo:     'MTN MoMo',
  moov_money:   'Moov Money',
  free_money:   'Free Money',
  airtel_money: 'Airtel Money',
  prepaid_visa: 'Visa prépayée',
};

const FEATURE_CONFIG = {
  sponsored_banner: { label: 'À la une',      Icon: Star,       color: 'bg-amber-100 text-amber-700' },
  top_category:     { label: 'Top catégorie', Icon: TrendingUp, color: 'bg-blue-100 text-blue-700'   },
};

// ── Boosts tab ────────────────────────────────────────────────────────────────
function BoostsPanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data, refetch } = useAdminGetBoosts({ status: statusFilter as any });
  const approve = useAdminApproveBoost();
  const reject  = useAdminRejectBoost();

  const boosts = (data as any)?.items ?? [];

  const handleApprove = (id: number) => {
    approve.mutate({ id }, {
      onSuccess: () => { toast({ title: 'Boost approuvé ✓', description: 'La mise en avant est activée.' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const handleReject = (id: number) => {
    reject.mutate({ id }, {
      onSuccess: () => { toast({ title: 'Boost refusé' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const statusColor: Record<string, string> = {
    pending:   'bg-yellow-100 text-yellow-800',
    completed: 'bg-emerald-100 text-emerald-700',
    failed:    'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-600',
  };

  return (
    <div>
      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: 'pending',   label: 'En attente' },
          { key: 'completed', label: 'Approuvés' },
          { key: 'failed',    label: 'Refusés' },
          { key: 'all',       label: 'Tous' },
        ].map(f => (
          <button key={f.key} onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors
              ${statusFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {boosts.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Zap className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucune demande de boost dans cette catégorie.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {boosts.map((boost: any) => {
            const fCfg = FEATURE_CONFIG[boost.featureType as keyof typeof FEATURE_CONFIG];
            const FIcon = fCfg?.Icon ?? Zap;
            return (
              <div key={boost.id} className="bg-card rounded-xl border p-5 space-y-3">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  {/* Listing + seller */}
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{boost.listingTitle}</p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="w-3.5 h-3.5" />
                      <span>{boost.sellerName ?? 'Inconnu'}</span>
                      <span className="font-mono text-xs">{boost.sellerPhone}</span>
                    </div>
                  </div>
                  {/* Status */}
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${statusColor[boost.status] ?? 'bg-muted text-muted-foreground'}`}>
                    {boost.status === 'pending'   ? 'En attente'
                   : boost.status === 'completed' ? 'Approuvé'
                   : boost.status === 'failed'    ? 'Refusé'
                                                  : boost.status}
                  </span>
                </div>

                {/* Boost details */}
                <div className="flex flex-wrap gap-2">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${fCfg?.color ?? 'bg-muted text-muted-foreground'}`}>
                    <FIcon className="w-3 h-3" />{fCfg?.label ?? boost.featureType}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                    <Clock className="w-3 h-3" />{boost.durationDays} jours
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-muted text-foreground">
                    {new Intl.NumberFormat('fr-FR').format(boost.amount)} FCFA
                  </span>
                  {boost.paymentMethod && (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                      {PROVIDER_LABELS[boost.paymentMethod] ?? boost.paymentMethod}
                    </span>
                  )}
                </div>

                {/* Reference */}
                {boost.reference && (
                  <div className="bg-muted/50 rounded-lg px-4 py-2.5 text-sm">
                    <span className="text-muted-foreground mr-2 text-xs uppercase tracking-wide">Référence :</span>
                    <span className="font-mono font-medium">{boost.reference}</span>
                  </div>
                )}

                <div className="text-xs text-muted-foreground">
                  {new Date(boost.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </div>

                {boost.status === 'pending' && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleApprove(boost.id)} disabled={approve.isPending}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approuver
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                      onClick={() => handleReject(boost.id)} disabled={reject.isPending}>
                      <XCircle className="w-3.5 h-3.5" /> Refuser
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Reports tab ───────────────────────────────────────────────────────────────
function ReportsPanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data, refetch } = useAdminGetReports({ status: statusFilter });
  const updateStatus = useAdminUpdateReportStatus();
  const updateUser   = useAdminUpdateUser();

  const reports = (data as any)?.items ?? [];

  const handleStatusChange = (id: number, status: ReportStatus) => {
    updateStatus.mutate({ id, data: { status } }, { onSuccess: () => refetch() });
  };

  const handleBan = (userId: number, isBanned: boolean) => {
    updateUser.mutate({ userId, data: { isBanned } }, {
      onSuccess: () => {
        toast({ title: isBanned ? 'Utilisateur banni' : 'Bannissement levé' });
        refetch();
      },
    });
  };

  const statusColor: Record<string, string> = {
    pending:   'bg-yellow-100 text-yellow-800',
    reviewed:  'bg-blue-100 text-blue-800',
    dismissed: 'bg-gray-100 text-gray-600',
  };

  return (
    <div>
      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: 'pending',   label: 'En attente' },
          { key: 'reviewed',  label: 'Traités' },
          { key: 'dismissed', label: 'Ignorés' },
          { key: 'all',       label: 'Tous' },
        ].map(f => (
          <button key={f.key} onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors
              ${statusFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {reports.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Flag className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucun signalement dans cette catégorie.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report: any) => (
            <div key={report.id} className="bg-card rounded-xl border p-5 space-y-3">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Utilisateur signalé</p>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold">{report.reportedName ?? 'Inconnu'}</span>
                    {report.reportedBanned && <Badge variant="destructive" className="text-[10px]">Banni</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{report.reportedPhone}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Signalé par</p>
                  <p className="font-medium text-sm">{report.reporterName ?? 'Inconnu'}</p>
                  <p className="text-xs text-muted-foreground font-mono">{report.reporterPhone}</p>
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusColor[report.status]}`}>
                  {report.status === 'pending' ? 'En attente' : report.status === 'reviewed' ? 'Traité' : 'Ignoré'}
                </span>
              </div>
              <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm">
                <span className="font-medium text-muted-foreground mr-2">Motif :</span>{report.reason}
              </div>
              <div className="text-xs text-muted-foreground">
                {new Date(report.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {report.status === 'pending' && (
                  <>
                    <Button size="sm" variant="outline" className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                      onClick={() => handleStatusChange(report.id, 'reviewed')}>
                      <CheckCircle className="w-3.5 h-3.5" /> Marquer traité
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-gray-500"
                      onClick={() => handleStatusChange(report.id, 'dismissed')}>
                      <XCircle className="w-3.5 h-3.5" /> Ignorer
                    </Button>
                  </>
                )}
                {!report.reportedBanned ? (
                  <Button size="sm" variant="destructive" className="gap-1.5 ml-auto"
                    onClick={() => handleBan(report.reportedId, true)}>
                    <Ban className="w-3.5 h-3.5" /> Bannir
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="gap-1.5 ml-auto text-green-600 border-green-200 hover:bg-green-50"
                    onClick={() => handleBan(report.reportedId, false)}>
                    <CheckCircle className="w-3.5 h-3.5" /> Lever le bannissement
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<AdminTab>('boosts');

  if (!isAuthenticated || user?.role !== 'admin') {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
        Accès réservé aux administrateurs.
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-8">
        <Shield className="w-7 h-7 text-primary" />
        <h1 className="text-2xl font-bold">Modération</h1>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-8 border-b">
        <button
          onClick={() => setTab('boosts')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'boosts'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Zap className="w-4 h-4" />Boosts
        </button>
        <button
          onClick={() => setTab('reports')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'reports'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Flag className="w-4 h-4" />Signalements
        </button>
      </div>

      {tab === 'boosts'  && <BoostsPanel />}
      {tab === 'reports' && <ReportsPanel />}
    </div>
  );
}
