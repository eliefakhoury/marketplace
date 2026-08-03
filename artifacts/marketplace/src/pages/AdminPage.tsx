import React, { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import {
  useAdminGetReports,
  useAdminUpdateReportStatus,
  useAdminUpdateUser,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Shield, Flag, Ban, CheckCircle, XCircle, User } from 'lucide-react';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';

export default function AdminPage() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');

  const { data, refetch } = useAdminGetReports({ status: statusFilter });
  const updateStatus = useAdminUpdateReportStatus();
  const updateUser   = useAdminUpdateUser();

  if (!isAuthenticated || user?.role !== 'admin') {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
        Accès réservé aux administrateurs.
      </div>
    );
  }

  const reports = (data as any)?.items ?? [];

  const handleStatusChange = (id: number, status: ReportStatus) => {
    updateStatus.mutate(
      { id, data: { status } },
      { onSuccess: () => refetch() },
    );
  };

  const handleBan = (userId: number, isBanned: boolean) => {
    updateUser.mutate(
      { userId, data: { isBanned } },
      {
        onSuccess: () => {
          toast({
            title: isBanned ? 'Utilisateur banni' : 'Bannissement levé',
            description: isBanned
              ? 'Cet utilisateur ne peut plus se connecter.'
              : 'Cet utilisateur peut se reconnecter.',
          });
          refetch();
        },
      },
    );
  };

  const statusColor: Record<string, string> = {
    pending:   'bg-yellow-100 text-yellow-800',
    reviewed:  'bg-blue-100 text-blue-800',
    dismissed: 'bg-gray-100 text-gray-600',
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-8">
        <Shield className="w-7 h-7 text-primary" />
        <h1 className="text-2xl font-bold">Modération</h1>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-6">
        {['pending', 'reviewed', 'dismissed', 'all'].map(s => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors
              ${statusFilter === s
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
          >
            {s === 'pending' ? 'En attente' : s === 'reviewed' ? 'Traités' : s === 'dismissed' ? 'Ignorés' : 'Tous'}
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
                {/* Reported user */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Utilisateur signalé</p>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold">{report.reportedName ?? 'Inconnu'}</span>
                    {report.reportedBanned && (
                      <Badge variant="destructive" className="text-[10px]">Banni</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{report.reportedPhone}</p>
                </div>

                {/* Reporter */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Signalé par</p>
                  <p className="font-medium text-sm">{report.reporterName ?? 'Inconnu'}</p>
                  <p className="text-xs text-muted-foreground font-mono">{report.reporterPhone}</p>
                </div>

                {/* Status badge */}
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusColor[report.status]}`}>
                  {report.status === 'pending' ? 'En attente' : report.status === 'reviewed' ? 'Traité' : 'Ignoré'}
                </span>
              </div>

              {/* Reason */}
              <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm text-foreground">
                <span className="font-medium text-muted-foreground mr-2">Motif :</span>
                {report.reason}
              </div>

              <div className="text-xs text-muted-foreground">
                {new Date(report.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </div>

              {/* Actions */}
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
                    <Ban className="w-3.5 h-3.5" /> Bannir l'utilisateur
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
