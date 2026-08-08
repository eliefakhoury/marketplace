import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2, ShieldCheck, ShieldAlert, Loader2,
  Camera, ImagePlus, RefreshCw, ChevronRight, AlertCircle, Clock,
  User, Users, IdCard, CreditCard, FileText, Clipboard,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

// ── Types ────────────────────────────────────────────────────────────────────

type Phase = 'loading' | 'unconfigured' | 'already_verified' | 'selfie' | 'id' | 'carteGrise' | 'submitting' | 'failed' | 'verified' | 'pending_review' | 'reverify' | 'reverify_submitting' | 'reverify_passed' | 'reverify_failed';

interface CaptureState {
  dataUrl: string | null;
}

interface Props {
  onStatusChange: (canProceed: boolean) => void;
  sellerRole: 'owner' | 'representative' | null;
  onSellerRoleChange: (role: 'owner' | 'representative' | null) => void;
  vehiclePhotoPaths?: string[];
}

// ── Camera capture hook ───────────────────────────────────────────────────────

function useCameraCapture(facingMode: 'user' | 'environment') {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => setReady(true);
      }
    } catch {
      setCameraError('Caméra inaccessible. Utilisez le bouton "Téléverser" ci-dessous.');
    }
  }, [facingMode]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false);
  }, []);

  const capture = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video) return null;
    const MAX = 1600;
    const scale = Math.min(1, MAX / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  }, []);

  useEffect(() => () => { stopCamera(); }, [stopCamera]);

  return { videoRef, ready, cameraError, startCamera, stopCamera, capture };
}

// ── Utility ───────────────────────────────────────────────────────────────────

async function getToken() {
  return localStorage.getItem('automoto_token') ?? '';
}

async function fetchStatus() {
  const res = await fetch('/api/verification/status', {
    headers: { Authorization: `Bearer ${await getToken()}` },
  });
  if (!res.ok) throw new Error('status_fetch_failed');
  return res.json() as Promise<{ configured: boolean; verified: boolean; verifiedName?: string; pendingReview?: boolean }>;
}

async function submitVerification(payload: {
  selfie: string;
  idFront: string;
  idBack?: string;
  carteGrise: string;
  mode?: 'owner' | 'representative';
  ownerIdFront?: string;
  procuration?: string;
  vehiclePhotoPaths?: string[];
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);
  try {
    const res = await fetch('/api/verification/submit', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await getToken()}`,
      },
      body: JSON.stringify(payload),
    });
    return res.json() as Promise<{
      verified: boolean; pendingReview?: boolean; verifiedName?: string; reason?: string; message?: string;
      idName?: string; cgName?: string; biometricScore?: number;
    }>;
  } finally {
    clearTimeout(timer);
  }
}

// ── Sub-component: CapturePanel ───────────────────────────────────────────────

interface CapturePanelProps {
  title: string;
  hint: string;
  icon: React.ReactNode;
  facingMode: 'user' | 'environment';
  captured: CaptureState;
  onCaptured: (dataUrl: string) => void;
  active?: boolean;
  disabled?: boolean;
}

function CapturePanel({ title, hint, icon, facingMode, captured, onCaptured, active, disabled }: CapturePanelProps) {
  const { videoRef, ready, cameraError, startCamera, stopCamera, capture } = useCameraCapture(facingMode);
  const [cameraOpen, setCameraOpen] = useState(false);

  const openCamera = async () => {
    setCameraOpen(true);
    await startCamera();
  };

  const handleCapture = () => {
    const dataUrl = capture();
    if (dataUrl) {
      stopCamera();
      setCameraOpen(false);
      onCaptured(dataUrl);
    }
  };

  const handleRetake = () => {
    onCaptured('');
    setCameraOpen(false);
    stopCamera();
  };

  // If already captured — show preview
  if (captured.dataUrl) {
    return (
      <div className={`rounded-xl border overflow-hidden ${disabled ? 'opacity-40 pointer-events-none' : 'border-green-200 bg-green-50/60'}`}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-green-200">
          <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />
          <span className="text-sm font-medium text-green-800">{title}</span>
          <button
            type="button"
            onClick={handleRetake}
            className="ml-auto text-xs text-green-700 underline underline-offset-2 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Reprendre
          </button>
        </div>
        <img
          src={captured.dataUrl}
          alt={title}
          className="w-full max-h-40 object-contain bg-black/5"
        />
      </div>
    );
  }

  return (
    <div className={`rounded-xl border overflow-hidden transition-all ${
      disabled
        ? 'border-dashed border-gray-200 bg-white opacity-40 pointer-events-none'
        : active
          ? 'border-gray-400 bg-white'
          : 'border-gray-200 bg-white'
    }`}>
      <div className="px-3 py-2.5 border-b border-gray-100">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">{hint}</p>
      </div>

      {cameraOpen ? (
        <div className="relative bg-black" style={{ aspectRatio: '4/3' }}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {!ready && !cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 gap-3 p-4">
              <p className="text-white text-xs text-center">{cameraError}</p>
              <button
                type="button"
                onClick={() => { setCameraOpen(false); stopCamera(); }}
                className="px-3 py-1.5 rounded-lg bg-white/20 text-white text-xs"
              >
                Fermer
              </button>
            </div>
          )}
          {ready && (
            <div className="absolute bottom-3 inset-x-0 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => { stopCamera(); setCameraOpen(false); }}
                className="px-3 py-1.5 rounded-lg bg-white/20 text-white text-xs backdrop-blur"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleCapture}
                className="px-4 py-1.5 rounded-lg bg-white text-black text-xs font-semibold"
              >
                📷 Capturer
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 px-3 py-5 bg-gray-100">
          <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-gray-200 border border-gray-200">
            {icon}
          </div>
          <button
            type="button"
            onClick={openCamera}
            className="w-full h-9 flex items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function VerificationStep({ onStatusChange, sellerRole, onSellerRoleChange, vehiclePhotoPaths }: Props) {
  const [phase, setPhase] = useState<Phase>('loading');

  const [selfie, setSelfie] = useState<CaptureState>({ dataUrl: null });
  const [idFront, setIdFront] = useState<CaptureState>({ dataUrl: null });
  const [ownerIdFront, setOwnerIdFront] = useState<CaptureState>({ dataUrl: null });
  const [procuration, setProcuration] = useState<CaptureState>({ dataUrl: null });
  const [carteGrise, setCarteGrise] = useState<CaptureState>({ dataUrl: null });
  const [submitError, setSubmitError] = useState<{ reason?: string; message: string; idName?: string; cgName?: string } | null>(null);
  const [verifiedName, setVerifiedName] = useState<string | null>(null);
  const [biometricScore, setBiometricScore] = useState<number | undefined>(undefined);

  // Which capture step the user is on (within the main phases)
  const captureStep =
    !selfie.dataUrl                                                 ? 'selfie'      as const :
    !idFront.dataUrl                                                ? 'id'          as const :
    sellerRole === 'representative' && !ownerIdFront.dataUrl        ? 'ownerID'     as const :
    sellerRole === 'representative' && !procuration.dataUrl         ? 'procuration' as const :
    !carteGrise.dataUrl                                             ? 'carteGrise'  as const :
    null;

  const allCaptured = !captureStep;

  useEffect(() => {
    (async () => {
      try {
        const status = await fetchStatus();
        if (!status.configured) {
          setPhase('unconfigured');
          onStatusChange(true);
        } else if (status.verified) {
          setVerifiedName(status.verifiedName ?? null);
          // Re-verification required: compare new selfie+ID against stored originals
          setPhase('reverify');
          onStatusChange(false);
        } else if (status.pendingReview) {
          setPhase('pending_review');
          onStatusChange(true); // allow them to continue while waiting
        } else {
          setPhase('selfie');
          onStatusChange(false);
        }
      } catch {
        setPhase('unconfigured');
        onStatusChange(true);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async () => {
    if (!selfie.dataUrl || !idFront.dataUrl || !carteGrise.dataUrl) return;
    if (sellerRole === 'representative' && (!ownerIdFront.dataUrl || !procuration.dataUrl)) return;
    setPhase('submitting');
    setSubmitError(null);
    try {
      const result = await submitVerification({
        selfie: selfie.dataUrl,
        idFront: idFront.dataUrl,
        carteGrise: carteGrise.dataUrl,
        mode: sellerRole ?? 'owner',
        ...(sellerRole === 'representative' && {
          ownerIdFront: ownerIdFront.dataUrl!,
          procuration: procuration.dataUrl!,
        }),
        ...(vehiclePhotoPaths?.length && { vehiclePhotoPaths }),
      });
      if (result.verified) {
        setVerifiedName(result.verifiedName ?? null);
        setBiometricScore(result.biometricScore);
        setPhase('verified');
        onStatusChange(true);
      } else if (result.pendingReview) {
        setPhase('pending_review');
        onStatusChange(true); // allow them to continue while waiting
      } else {
        setSubmitError({
          reason: result.reason,
          message: result.message ?? 'Vérification échouée.',
          idName: result.idName,
          cgName: result.cgName,
        });
        setPhase('failed');
        onStatusChange(false);
      }
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      setSubmitError({
        message: isTimeout
          ? 'La vérification a pris trop de temps. Veuillez réessayer.'
          : 'Erreur de connexion. Veuillez réessayer.',
      });
      setPhase('failed');
      onStatusChange(false);
    }
  };

  const handleRetry = () => {
    setSubmitError(null);
    onSellerRoleChange(null);
    setSelfie({ dataUrl: null });
    setIdFront({ dataUrl: null });
    setOwnerIdFront({ dataUrl: null });
    setProcuration({ dataUrl: null });
    setCarteGrise({ dataUrl: null });
    setPhase('selfie');
    onStatusChange(false);
  };

  const handleListingCheck = async () => {
    if (!selfie.dataUrl || !idFront.dataUrl || !carteGrise.dataUrl) return;
    setPhase('reverify_submitting');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 40_000);
      let result: { passed: boolean; skipped?: boolean; reason?: string; message?: string };
      try {
        const res = await fetch('/api/verification/listing-check', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}` },
          body: JSON.stringify({ selfie: selfie.dataUrl, idFront: idFront.dataUrl, carteGrise: carteGrise.dataUrl }),
        });
        result = await res.json();
      } finally {
        clearTimeout(timer);
      }
      if (result.passed) {
        setPhase('reverify_passed');
      } else {
        setSubmitError({ reason: result.reason, message: result.message ?? 'Correspondance insuffisante.' });
        setPhase('reverify_failed');
      }
      // Non-blocking: the seller always proceeds regardless of the biometric result.
      // The result is logged server-side for admin review during final verification.
      onStatusChange(true);
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError';
      setSubmitError({ message: isTimeout ? 'Délai dépassé. Veuillez réessayer.' : 'Erreur de connexion.' });
      // Even a network error must not block the seller from posting.
      setPhase('reverify_failed');
      onStatusChange(true);
    }
  };

  const handleReverifyRetry = () => {
    setSubmitError(null);
    setSelfie({ dataUrl: null });
    setIdFront({ dataUrl: null });
    setCarteGrise({ dataUrl: null });
    setPhase('reverify');
    onStatusChange(false);
  };


  // ── Re-verification (already-verified seller must re-confirm identity per listing) ──
  if (phase === 'reverify') {
    const reverifyStep = !selfie.dataUrl ? 'selfie' : !idFront.dataUrl ? 'id' : !carteGrise.dataUrl ? 'carteGrise' : null;
    const reverifySteps = [
      { key: 'selfie',     label: 'Selfie',           done: !!selfie.dataUrl },
      { key: 'id',         label: "Pièce d'identité", done: !!idFront.dataUrl },
      { key: 'carteGrise', label: 'Carte grise',       done: !!carteGrise.dataUrl },
    ];
    return (
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0" />
          <div className="flex-1">
            <h3 className="font-semibold text-base">Confirmation d'identité et de propriété</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Selfie, pièce d'identité et carte grise du véhicule requis pour chaque annonce.
            </p>
          </div>
          {verifiedName && (
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-full whitespace-nowrap">
              ✓ {verifiedName}
            </span>
          )}
        </div>

        {/* Progress pills */}
        <div className="px-6 pt-4 flex items-center gap-1.5 flex-wrap">
          {reverifySteps.map((s, i) => (
            <React.Fragment key={s.key}>
              <div className={`flex items-center rounded-full font-medium text-xs px-2 py-1 transition-all ${
                s.done
                  ? 'bg-green-100 text-green-700'
                  : reverifyStep === s.key
                    ? 'bg-primary/10 text-primary ring-1 ring-primary/30'
                    : 'bg-gray-100 text-muted-foreground'
              }`}>
                {s.done ? '✓ ' : ''}{s.label}
              </div>
              {i < reverifySteps.length - 1 && <ChevronRight className="w-3 h-3 text-gray-400 flex-shrink-0" />}
            </React.Fragment>
          ))}
        </div>

        <div className="px-6 pt-4 pb-7 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <CapturePanel
              title="Selfie"
              hint="Visage bien éclairé, de face"
              icon={<User className="w-8 h-8 text-gray-600" />}
              facingMode="user"
              active={reverifyStep === 'selfie'}
              captured={selfie}
              onCaptured={(dataUrl) => setSelfie({ dataUrl: dataUrl || null })}
            />
            <CapturePanel
              title="Pièce d'identité"
              hint="La même que lors de la vérification"
              icon={<IdCard className="w-8 h-8 text-gray-600" />}
              facingMode="environment"
              active={reverifyStep === 'id'}
              disabled={!selfie.dataUrl}
              captured={idFront}
              onCaptured={(dataUrl) => setIdFront({ dataUrl: dataUrl || null })}
            />
            <CapturePanel
              title="Carte grise"
              hint="Au nom du propriétaire du véhicule"
              icon={<FileText className="w-8 h-8 text-gray-600" />}
              facingMode="environment"
              active={reverifyStep === 'carteGrise'}
              disabled={!idFront.dataUrl}
              captured={carteGrise}
              onCaptured={(dataUrl) => setCarteGrise({ dataUrl: dataUrl || null })}
            />
          </div>

          {!reverifyStep && (
            <Button
              type="button"
              onClick={handleListingCheck}
              className="w-full h-11 gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <ShieldCheck className="w-4 h-4" /> Vérifier mon identité et la carte grise
            </Button>
          )}
          <p className="text-[11px] text-muted-foreground text-center">
            Ces captures sont analysées par IA — elles ne sont pas conservées après la vérification.
          </p>
        </div>
      </div>
    );
  }

  if (phase === 'reverify_submitting') {
    return (
      <div className="bg-white rounded-2xl border border-blue-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-blue-500 animate-spin flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base">Vérification en cours…</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Comparaison avec vos documents d'origine</p>
          </div>
        </div>
        <div className="px-6 pb-5 space-y-1.5">
          {['Comparaison biométrique avec vos documents d\'origine', 'Lecture OCR de la carte grise', 'Contrôle du nom du propriétaire'].map((s) => (
            <div key={s} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />{s}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (phase === 'reverify_passed') {
    return (
      <div className="bg-white rounded-2xl border border-green-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-green-100 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-green-800">Identité confirmée</h3>
            {verifiedName && <p className="text-xs text-green-600 mt-0.5">{verifiedName}</p>}
          </div>
        </div>
        <div className="px-6 py-4 bg-green-50/50">
          <p className="text-sm text-green-700">
            Votre selfie et votre pièce d'identité correspondent bien à vos documents d'origine.
          </p>
        </div>
      </div>
    );
  }

  if (phase === 'reverify_failed') {
    const isNameMismatch = submitError?.reason === 'name_mismatch';
    return (
      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-amber-100 flex items-center gap-3">
          <Clock className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-amber-800">
              {isNameMismatch ? 'Propriétaire non concordant' : 'Vérification transmise à notre équipe'}
            </h3>
            <p className="text-xs text-amber-600 mt-0.5">
              {isNameMismatch ? 'Le nom sur la carte grise ne correspond pas à votre pièce d\'identité' : 'Votre annonce sera publiée après examen'}
            </p>
          </div>
        </div>
        <div className="px-6 py-4 bg-amber-50/50 space-y-3">
          <p className="text-sm text-amber-700 leading-relaxed">
            {submitError?.message ?? "Votre identité n'a pas pu être confirmée automatiquement. Notre équipe examinera votre dossier avant la mise en ligne de l'annonce."}
          </p>
          {isNameMismatch && submitError?.idName && submitError?.cgName && (
            <div className="rounded-lg bg-amber-100 border border-amber-200 px-4 py-3 text-xs space-y-1">
              <div><span className="font-medium">Pièce d'identité :</span> {submitError.idName}</div>
              <div><span className="font-medium">Carte grise :</span> {submitError.cgName}</div>
            </div>
          )}
          <p className="text-xs text-amber-600">Vous pouvez continuer la publication — notre équipe traitera votre dossier.</p>
          <button
            type="button"
            onClick={handleReverifyRetry}
            className="w-full py-2 rounded-xl border border-amber-300 text-amber-800 text-sm font-medium hover:bg-amber-100 transition-colors"
          >
            Réessayer avec d'autres documents
          </button>
        </div>
      </div>
    );
  }

  // ── Already verified ──────────────────────────────────────────────────────
  if (phase === 'already_verified' || phase === 'verified') {
    return (
      <div className="bg-white rounded-2xl border border-green-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-green-100 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-green-800">Identité vérifiée</h3>
            {verifiedName && (
              <p className="text-xs text-green-600 mt-0.5">{verifiedName}</p>
            )}
          </div>
        </div>
        <div className="px-6 py-4 bg-green-50/50 space-y-1">
          <p className="text-sm text-green-700">
            Votre identité et votre propriété du véhicule ont été confirmées. Un badge vérifié apparaîtra sur vos annonces.
          </p>
          {biometricScore !== undefined && (
            <p className="text-[11px] text-green-600">
              Score biométrique : {Math.round(biometricScore * 100)} %
            </p>
          )}
        </div>
      </div>
    );
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (phase === 'loading') {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 flex items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Vérification du statut…</span>
      </div>
    );
  }

  // ── Unconfigured ──────────────────────────────────────────────────────────
  if (phase === 'unconfigured') {
    return (
      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-amber-100 flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base">Vérification d'identité</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Fonctionnalité en cours d'activation</p>
          </div>
        </div>
        <div className="px-6 py-5">
          <p className="text-sm text-muted-foreground leading-relaxed">
            La vérification d'identité vendeur sera bientôt disponible. Vous pouvez continuer sans vérification pour l'instant.
          </p>
        </div>
      </div>
    );
  }

  // ── Submitting ────────────────────────────────────────────────────────────
  if (phase === 'submitting') {
    return (
      <div className="bg-white rounded-2xl border border-blue-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-blue-500 animate-spin flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base">Analyse en cours…</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Vérification biométrique et contrôle de la carte grise
            </p>
          </div>
        </div>
        <div className="px-6 pb-5 space-y-1.5">
          {(sellerRole === 'representative'
            ? ['Comparaison selfie / votre pièce d\'identité', 'Lecture de la carte grise', 'Contrôle du nom sur la pièce du propriétaire', 'Procuration transmise pour examen manuel (24 h)']
            : ['Comparaison selfie / pièce d\'identité', 'Lecture de la carte grise', 'Contrôle du nom du propriétaire']
          ).map((step) => (
            <div key={step} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
              {step}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── Pending admin review ──────────────────────────────────────────────────
  if (phase === 'pending_review') {
    return (
      <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-amber-100 flex items-center gap-3">
          <Clock className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-amber-800">Vérification en cours d'examen</h3>
            <p className="text-xs text-amber-600 mt-0.5">Examen manuel par notre équipe</p>
          </div>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Votre dossier a été transmis à notre équipe pour vérification manuelle. Vous pourrez publier des annonces dès maintenant et recevrez une confirmation sous 24 h.
          </p>
          <div className="rounded-lg bg-amber-50 border border-amber-100 px-4 py-3 text-xs text-amber-700 leading-relaxed">
            💡 Si votre pièce d'identité n'a pas été reconnue automatiquement, notre équipe la vérifiera directement.
          </div>
          <button
            onClick={handleRetry}
            className="w-full mt-1 py-2.5 rounded-xl border border-amber-300 text-amber-800 text-sm font-medium hover:bg-amber-50 transition-colors"
          >
            Réessayer la vérification
          </button>
        </div>
      </div>
    );
  }

  // ── Failed ────────────────────────────────────────────────────────────────
  if (phase === 'failed') {
    return (
      <div className="bg-white rounded-2xl border border-red-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-red-100 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-base text-red-800">Vérification échouée</h3>
            <p className="text-xs text-red-600 mt-0.5">
              {submitError?.reason === 'biometric_failed' && 'Correspondance biométrique insuffisante'}
              {submitError?.reason === 'name_mismatch' && 'Nom du propriétaire non concordant'}
              {!submitError?.reason && 'Erreur lors de la vérification'}
            </p>
          </div>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            {submitError?.message}
          </p>
          {submitError?.reason === 'name_mismatch' && submitError.idName && submitError.cgName && (
            <div className="rounded-lg bg-red-50 px-4 py-3 text-xs space-y-1">
              <div><span className="font-medium">Pièce d'identité :</span> {submitError.idName}</div>
              <div><span className="font-medium">Carte grise :</span> {submitError.cgName}</div>
            </div>
          )}
          <Button type="button" onClick={handleRetry} className="w-full gap-2">
            <RefreshCw className="w-4 h-4" /> Recommencer la vérification
          </Button>
        </div>
      </div>
    );
  }

  // ── Capture flow ──────────────────────────────────────────────────────────
  const ownerSteps = [
    { key: 'selfie',     label: 'Selfie',            icon: '🤳', done: !!selfie.dataUrl },
    { key: 'id',         label: 'Pièce d\'identité', icon: '🪪', done: !!idFront.dataUrl },
    { key: 'carteGrise', label: 'Carte grise',        icon: '📄', done: !!carteGrise.dataUrl },
  ];
  const repSteps = [
    { key: 'selfie',      label: 'Selfie',             icon: '🤳', done: !!selfie.dataUrl },
    { key: 'id',          label: 'Votre CNI',           icon: '🪪', done: !!idFront.dataUrl },
    { key: 'ownerID',     label: 'CNI propriétaire',    icon: '🪪', done: !!ownerIdFront.dataUrl },
    { key: 'procuration', label: 'Procuration',          icon: '📋', done: !!procuration.dataUrl },
    { key: 'carteGrise',  label: 'Carte grise',          icon: '📄', done: !!carteGrise.dataUrl },
  ];
  const steps = sellerRole === 'representative' ? repSteps : ownerSteps;

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-gray-100 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0" />
        <div className="flex-1">
          <h3 className="font-semibold text-base">Vérification du propriétaire</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {sellerRole === 'representative'
              ? 'Vous vendez en tant que mandataire avec procuration'
              : 'Obligatoire — prouve que vous êtes bien le propriétaire du véhicule'}
          </p>
        </div>
      </div>

      {/* ── Role picker — always visible ── */}
      <div className="px-6 py-5 space-y-4 border-b border-gray-100">
        <p className="text-sm font-medium text-foreground">Vous êtes…</p>
        <div className="grid grid-cols-2 gap-3">
          {([
            { role: 'owner', icon: <User className="w-8 h-8" />, label: 'Le propriétaire', sub: 'Le véhicule est à votre nom' },
            { role: 'representative', icon: <Users className="w-8 h-8" />, label: 'Un mandataire', sub: 'Vous vendez pour le compte du propriétaire' },
          ] as const).map(({ role, icon, label, sub }) => {
            const selected = sellerRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => {
                  if (sellerRole !== role) {
                    setSelfie({ dataUrl: null });
                    setIdFront({ dataUrl: null });
                    setOwnerIdFront({ dataUrl: null });
                    setProcuration({ dataUrl: null });
                    setCarteGrise({ dataUrl: null });
                    onSellerRoleChange(role);
                  }
                }}
                className={`flex flex-col items-center gap-2 rounded-xl border-2 px-4 py-5 text-center active:scale-[0.98] transition-all ${
                  selected
                    ? 'border-foreground bg-foreground text-white'
                    : 'border-gray-200 text-muted-foreground hover:border-gray-400 hover:bg-gray-50'
                }`}
              >
                <div className={`flex items-center justify-center w-16 h-16 rounded-2xl border ${selected ? 'bg-white/15 border-white/20' : 'bg-gray-200 border-gray-200'}`}>
                  {icon}
                </div>
                <span className="text-sm font-semibold">{label}</span>
                <span className={`text-[11px] leading-snug ${selected ? 'text-white/70' : 'text-muted-foreground'}`}>{sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Capture panels — expand inline below role picker ── */}
      {sellerRole && (
        <>
          {/* Progress pills */}
          <div className="px-6 pt-4 flex items-center gap-1.5 flex-wrap">
            {steps.map((s, i) => {
              const isActive = captureStep === s.key;
              return (
                <React.Fragment key={s.key}>
                  <div className={`flex items-center rounded-full font-medium transition-all ${
                    s.done
                      ? 'bg-green-100 text-green-700 text-xs font-semibold px-2 py-1'
                      : isActive
                        ? 'bg-primary/10 text-primary ring-1 ring-primary/30 text-xs font-semibold px-2 py-1'
                        : 'bg-gray-100 text-muted-foreground text-xs font-semibold px-2 py-1'
                  }`}>
                    {s.done ? '✓ ' : ''}{s.label}
                  </div>
                  {i < steps.length - 1 && (
                    <ChevronRight className="w-3 h-3 text-gray-400 flex-shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* ── All panels side-by-side in a grid ── */}
          <div className="px-6 pt-4 pb-7 space-y-3">
            <div className={`grid gap-3 ${sellerRole === 'representative' ? 'grid-cols-3' : 'grid-cols-3'}`}>
              {/* 1. Selfie */}
              <CapturePanel
                title="Selfie"
                hint="Visage bien éclairé, sans lunettes de soleil"
                icon={<User className="w-8 h-8 text-gray-600" />}
                facingMode="user"
                active={captureStep === 'selfie'}
                captured={selfie}
                onCaptured={(dataUrl) => setSelfie({ dataUrl: dataUrl || null })}
              />

              {/* 2. Your ID */}
              <CapturePanel
                title={sellerRole === 'representative' ? 'Votre CNI' : 'Pièce d\'identité'}
                hint="CNI, passeport ou permis (côté photo)"
                icon={<IdCard className="w-8 h-8 text-gray-600" />}
                facingMode="environment"
                active={captureStep === 'id'}
                disabled={!selfie.dataUrl}
                captured={idFront}
                onCaptured={(dataUrl) => setIdFront({ dataUrl: dataUrl || null })}
              />

              {sellerRole === 'representative' ? (
                <>
                  {/* 3. Owner's ID */}
                  <CapturePanel
                    title="CNI propriétaire"
                    hint="CNI ou passeport du propriétaire"
                    icon={<IdCard className="w-8 h-8 text-gray-600" />}
                    facingMode="environment"
                    active={captureStep === 'ownerID'}
                    disabled={!idFront.dataUrl}
                    captured={ownerIdFront}
                    onCaptured={(dataUrl) => setOwnerIdFront({ dataUrl: dataUrl || null })}
                  />
                  {/* 4. Procuration */}
                  <CapturePanel
                    title="Procuration"
                    hint="Document signé par le propriétaire"
                    icon={<Clipboard className="w-8 h-8 text-gray-600" />}
                    facingMode="environment"
                    active={captureStep === 'procuration'}
                    disabled={!ownerIdFront.dataUrl}
                    captured={procuration}
                    onCaptured={(dataUrl) => setProcuration({ dataUrl: dataUrl || null })}
                  />
                </>
              ) : null}

              {/* Carte grise */}
              <CapturePanel
                title="Carte grise"
                hint="Au nom du propriétaire"
                icon={<CreditCard className="w-8 h-8 text-gray-600" />}
                facingMode="environment"
                active={captureStep === 'carteGrise'}
                disabled={sellerRole === 'owner' ? !idFront.dataUrl : !procuration.dataUrl}
                captured={carteGrise}
                onCaptured={(dataUrl) => setCarteGrise({ dataUrl: dataUrl || null })}
              />
            </div>

            {/* Submit */}
            {allCaptured && (
              <Button
                type="button"
                onClick={handleSubmit}
                className="w-full h-11 gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <ShieldCheck className="w-4 h-4" /> Vérifier mon identité
              </Button>
            )}

            <p className="text-[11px] text-muted-foreground text-center">
              Vérification sécurisée — vos données ne sont pas partagées avec des tiers.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
