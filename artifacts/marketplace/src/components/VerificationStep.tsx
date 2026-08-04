import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ShieldCheck, ShieldAlert, Loader2, ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

type VerificationStatus =
  | 'loading'
  | 'unconfigured'
  | 'verified'
  | 'unverified'
  | 'pending'
  | 'failed';

interface Props {
  /** Called every time the effective "can proceed" state changes */
  onStatusChange: (canProceed: boolean) => void;
}

async function fetchStatus(): Promise<{ configured: boolean; verified: boolean }> {
  const token = localStorage.getItem('automoto_token') ?? '';
  const res = await fetch('/api/verification/status', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('status_fetch_failed');
  return res.json();
}

async function startVerification(): Promise<{ link?: string; alreadyVerified?: boolean }> {
  const token = localStorage.getItem('automoto_token') ?? '';
  const res = await fetch('/api/verification/start', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'start_failed');
  }
  return res.json();
}

export default function VerificationStep({ onStatusChange }: Props) {
  const [status, setStatus] = useState<VerificationStatus>('loading');
  const [smileLink, setSmileLink] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const loadStatus = async () => {
    try {
      const { configured, verified } = await fetchStatus();
      if (!configured) {
        setStatus('unconfigured');
        onStatusChange(true); // allow proceeding when not configured
      } else if (verified) {
        setStatus('verified');
        stopPolling();
        onStatusChange(true);
      } else {
        // Only switch back to 'unverified' if we weren't already pending
        setStatus(prev => prev === 'pending' ? 'pending' : 'unverified');
        onStatusChange(false);
      }
    } catch {
      // Don't block the user if the status endpoint fails
      setStatus('unconfigured');
      onStatusChange(true);
    }
  };

  useEffect(() => {
    loadStatus();
    return () => stopPolling();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStart = async () => {
    setStarting(true);
    setErrorMsg(null);
    try {
      const result = await startVerification();
      if (result.alreadyVerified) {
        setStatus('verified');
        onStatusChange(true);
        return;
      }
      if (result.link) {
        setSmileLink(result.link);
        window.open(result.link, '_blank', 'noopener,noreferrer');
        setStatus('pending');
        onStatusChange(false);
        // Poll every 5 seconds for verification completion
        pollRef.current = setInterval(loadStatus, 5000);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur inconnue';
      setErrorMsg(msg);
    } finally {
      setStarting(false);
    }
  };

  const handleReopen = () => {
    if (smileLink) window.open(smileLink, '_blank', 'noopener,noreferrer');
  };

  const handleRefresh = () => {
    loadStatus();
  };

  // ── Loading ───────────────────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 flex items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Vérification du statut…</span>
      </div>
    );
  }

  // ── Already verified ──────────────────────────────────────────────────────
  if (status === 'verified') {
    return (
      <div className="bg-white rounded-2xl border border-green-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-green-100 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-green-800">Identité vérifiée</h3>
            <p className="text-xs text-green-600 mt-0.5">Votre identité a été confirmée avec succès.</p>
          </div>
        </div>
        <div className="px-6 py-5 bg-green-50/50">
          <p className="text-sm text-green-700">
            Votre compte est certifié. Les acheteurs verront un badge de vérification sur vos annonces,
            ce qui renforce leur confiance.
          </p>
        </div>
      </div>
    );
  }

  // ── Not configured (SmileID keys not set up) ──────────────────────────────
  if (status === 'unconfigured') {
    return (
      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-amber-100 flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base">Vérification d'identité</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Fonctionnalité en cours d'activation</p>
          </div>
        </div>
        <div className="px-6 py-5 space-y-3">
          <p className="text-sm text-muted-foreground leading-relaxed">
            La vérification d'identité vendeur sera bientôt disponible. Elle permettra d'apposer un badge
            de confiance sur vos annonces et d'augmenter vos chances de vente.
          </p>
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
            Vous pouvez continuer sans vérification pour l'instant.
          </p>
        </div>
      </div>
    );
  }

  // ── Pending (verification in progress) ───────────────────────────────────
  if (status === 'pending') {
    return (
      <div className="bg-white rounded-2xl border border-blue-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-blue-100 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-blue-500 animate-spin flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base">Vérification en cours…</h3>
            <p className="text-xs text-muted-foreground mt-0.5">En attente de la confirmation ID Analyzer</p>
          </div>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Complétez le processus de vérification dans l'onglet qui vient de s'ouvrir. Cette page se
            mettra à jour automatiquement dès confirmation.
          </p>
          <div className="flex gap-2 flex-wrap">
            {smileLink && (
              <Button type="button" variant="outline" size="sm" onClick={handleReopen} className="gap-1.5">
                <ExternalLink className="w-3.5 h-3.5" /> Rouvrir le lien
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={handleRefresh} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Actualiser le statut
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── Unverified (default — prompt to start) ────────────────────────────────
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-gray-100 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0" />
        <div>
          <h3 className="font-semibold text-base">Vérification d'identité</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Obligatoire pour publier une annonce</p>
        </div>
      </div>
      <div className="px-6 py-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { icon: '🪪', title: 'Pièce d\'identité', desc: 'CNI, passeport ou permis de conduire' },
            { icon: '🤳', title: 'Selfie rapide', desc: 'Une photo de vous en quelques secondes' },
            { icon: '✅', title: 'Badge de confiance', desc: 'Vos annonces affichent un badge vérifié' },
          ].map(item => (
            <div key={item.title} className="flex flex-col items-center text-center p-3 bg-gray-50 rounded-xl gap-1.5">
              <span className="text-2xl">{item.icon}</span>
              <span className="text-xs font-semibold text-foreground">{item.title}</span>
              <span className="text-[11px] text-muted-foreground leading-tight">{item.desc}</span>
            </div>
          ))}
        </div>

        {errorMsg && (
          <p className="text-sm text-destructive bg-red-50 rounded-lg px-3 py-2">
            Erreur : {errorMsg}
          </p>
        )}

        <Button
          type="button"
          onClick={handleStart}
          disabled={starting}
          className="w-full h-11 gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {starting
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Préparation…</>
            : <><ShieldCheck className="w-4 h-4" /> Vérifier mon identité</>
          }
        </Button>
        <p className="text-[11px] text-muted-foreground text-center leading-tight">
          Processus sécurisé fourni par ID Analyzer — vos données ne sont pas partagées avec AutoMoto.
        </p>
      </div>
    </div>
  );
}
