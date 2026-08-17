import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useGetMyDealer, customFetch } from '@workspace/api-client-react';
import { Lock, KeyRound, Loader2, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

type GateState = 'init' | 'skip' | 'setup' | 'active' | 'locked' | 'error';

const INACTIVITY_MS = 5 * 60 * 1000; // 5 minutes
const ACTIVITY_EVENTS = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'] as const;

// ── 4-digit PIN input ─────────────────────────────────────────────────────────
function PinInput({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  const handleChange = (idx: number, char: string) => {
    const digit = char.replace(/\D/g, '').slice(-1);
    const next = [...value];
    next[idx] = digit;
    onChange(next);
    if (digit && idx < 3) refs[idx + 1].current?.focus();
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !value[idx] && idx > 0) {
      const next = [...value];
      next[idx - 1] = '';
      onChange(next);
      refs[idx - 1].current?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4).split('');
    if (!digits.length) return;
    e.preventDefault();
    const next = ['', '', '', ''];
    digits.forEach((d, i) => { next[i] = d; });
    onChange(next);
    const focusIdx = Math.min(digits.length, 3);
    refs[focusIdx].current?.focus();
  };

  return (
    <div className="flex gap-3 justify-center">
      {value.map((v, i) => (
        <input
          key={i}
          ref={refs[i]}
          type="tel"
          inputMode="numeric"
          maxLength={1}
          value={v ? '●' : ''}
          disabled={disabled}
          onChange={e => handleChange(i, e.target.value === '●' ? '' : e.target.value)}
          onKeyDown={e => handleKeyDown(i, e)}
          onPaste={i === 0 ? handlePaste : undefined}
          onFocus={e => e.target.select()}
          className="w-14 h-14 text-center text-2xl font-bold rounded-xl border-2 border-border bg-background focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50 transition-colors"
        />
      ))}
    </div>
  );
}

// ── PIN Setup modal ───────────────────────────────────────────────────────────
function PinSetupScreen({ dealerId, staffId, onDone }: { dealerId: number; staffId: number; onDone: () => void }) {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [pin, setPin] = useState(['', '', '', '']);
  const [confirm, setConfirm] = useState(['', '', '', '']);
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pinComplete = pin.every(d => d !== '');
  const confirmComplete = confirm.every(d => d !== '');

  // Auto-advance to confirm step when 4 digits entered
  useEffect(() => {
    if (pinComplete && step === 'enter') {
      setTimeout(() => setStep('confirm'), 200);
    }
  }, [pinComplete, step]);

  // Auto-submit when confirm is complete
  useEffect(() => {
    if (confirmComplete && step === 'confirm') handleSave();
  }, [confirmComplete, step]);

  const handleSave = async () => {
    const p1 = pin.join('');
    const p2 = confirm.join('');
    if (p1 !== p2) {
      setError('Les codes ne correspondent pas. Réessayez.');
      setConfirm(['', '', '', '']);
      setStep('enter');
      setPin(['', '', '', '']);
      return;
    }
    setSaving(true);
    setError('');
    try {
      // customFetch resolves on 2xx and throws ApiError otherwise
      await customFetch(`/api/dealers/${dealerId}/staff/me/pin`, {
        method: 'PUT',
        body: JSON.stringify({ pin: p1 }),
      });
      toast({ title: 'Code PIN enregistré', description: 'Votre code PIN est maintenant actif.' });
      onDone();
    } catch {
      setError("Erreur lors de l\u2019enregistrement. Réessayez.");
      setPin(['', '', '', '']);
      setConfirm(['', '', '', '']);
      setStep('enter');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-background/95 backdrop-blur-sm">
      <div className="w-full max-w-sm mx-4 rounded-2xl border bg-card shadow-2xl p-8 flex flex-col items-center gap-6">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
          <KeyRound className="w-8 h-8 text-primary" />
        </div>
        <div className="text-center">
          <h2 className="text-xl font-bold mb-1">Créer votre code PIN</h2>
          <p className="text-sm text-muted-foreground">
            {step === 'enter'
              ? 'Choisissez un code à 4 chiffres pour sécuriser votre accès au portail.'
              : 'Confirmez votre code PIN.'}
          </p>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-2">
          <div className={`w-2.5 h-2.5 rounded-full transition-colors ${step === 'enter' ? 'bg-primary' : 'bg-primary/30'}`} />
          <div className={`w-2.5 h-2.5 rounded-full transition-colors ${step === 'confirm' ? 'bg-primary' : 'bg-muted'}`} />
        </div>

        {step === 'enter' ? (
          <PinInput value={pin} onChange={setPin} disabled={saving} />
        ) : (
          <PinInput value={confirm} onChange={setConfirm} disabled={saving} />
        )}

        {saving && <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />}
        {error && <p className="text-sm text-destructive text-center">{error}</p>}

        <p className="text-[11px] text-muted-foreground text-center">
          Ce code vous sera demandé après 5 minutes d'inactivité dans le portail.
        </p>

        <button
          onClick={() => navigate('/account')}
          disabled={saving}
          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
          data-testid="button-pin-setup-exit-personal"
        >
          Retour à mon compte
        </button>
      </div>
    </div>
  );
}

// ── PIN Lock screen ───────────────────────────────────────────────────────────
function PinLockScreen({ dealerId, userName, onUnlock, onReset }: { dealerId: number; userName: string; onUnlock: () => void; onReset: () => void }) {
  const [pin, setPin] = useState(['', '', '', '']);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  // Forgot-PIN flow: 'idle' → 'sending' → 'otp' (code sent, waiting for input)
  const [forgotStep, setForgotStep] = useState<'idle' | 'sending' | 'otp'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState('');

  const MAX_ATTEMPTS = 5;

  const handleForgotRequest = async () => {
    setForgotStep('sending');
    setOtpError('');
    try {
      await customFetch(`/api/dealers/${dealerId}/staff/me/pin/reset-request`, { method: 'POST' });
      setForgotStep('otp');
    } catch (err: any) {
      setForgotStep('idle');
      setError(err?.data?.error || "Impossible d'envoyer le code. Réessayez.");
    }
  };

  const handleForgotVerify = async () => {
    if (otpBusy || !otpCode.trim()) return;
    setOtpBusy(true);
    setOtpError('');
    try {
      await customFetch(`/api/dealers/${dealerId}/staff/me/pin/reset-verify`, {
        method: 'POST',
        body: JSON.stringify({ otp: otpCode.trim() }),
      });
      onReset(); // PIN cleared server-side — gate switches to setup screen
    } catch (err: any) {
      setOtpError(err?.status === 403 ? 'Code incorrect ou expiré.' : (err?.data?.error || 'Erreur. Réessayez.'));
      setOtpBusy(false);
    }
  };

  // Auto-verify when 4 digits filled
  useEffect(() => {
    if (pin.every(d => d !== '')) handleVerify(pin.join(''));
  }, [pin]);

  // The PIN only guards the professional portal — never lock the user out of
  // their personal account. Too many attempts (or a manual exit) just leaves
  // the portal and returns to the personal space. Uses router navigation so
  // the app's base path is respected (a raw '/' would leave the app).
  const [, navigate] = useLocation();
  const exitToPersonal = () => {
    setLoggingOut(true);
    navigate('/account');
  };

  const handleVerify = async (code: string) => {
    setVerifying(true);
    setError('');
    try {
      // customFetch resolves on 2xx and throws ApiError (with .status) otherwise
      await customFetch(`/api/dealers/${dealerId}/staff/me/pin/verify`, {
        method: 'POST',
        body: JSON.stringify({ pin: code }),
      });
      onUnlock();
    } catch (err: any) {
      if (err?.status === 404) {
        // PIN was cleared server-side (e.g. admin reset) while this lock screen
        // was open — switch to the setup screen instead of showing "wrong PIN".
        onReset();
        return;
      }
      if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
        // Wrong PIN
        const newAttempts = attempts + 1;
        setAttempts(newAttempts);
        setPin(['', '', '', '']);
        if (newAttempts >= MAX_ATTEMPTS) {
          setError('Trop de tentatives. Retour à votre compte…');
          setTimeout(exitToPersonal, 1500);
        } else {
          setError(`Code incorrect. ${MAX_ATTEMPTS - newAttempts} tentative${MAX_ATTEMPTS - newAttempts > 1 ? 's' : ''} restante${MAX_ATTEMPTS - newAttempts > 1 ? 's' : ''}.`);
        }
      } else {
        setError('Erreur réseau. Réessayez.');
        setPin(['', '', '', '']);
      }
    } finally {
      setVerifying(false);
    }
  };

  const initials = userName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?';

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-background/98 backdrop-blur-sm">
      <div className="w-full max-w-sm mx-4 rounded-2xl border bg-card shadow-2xl p-8 flex flex-col items-center gap-6">
        {/* Avatar */}
        <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xl font-bold">
          {initials}
        </div>

        <div className="text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <Lock className="w-4 h-4 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Portail verrouillé</h2>
          </div>
          <p className="text-sm text-muted-foreground">{userName}</p>
          <p className="text-xs text-muted-foreground mt-1">Entrez votre code PIN pour continuer</p>
        </div>

        {forgotStep === 'otp' ? (
          <>
            <p className="text-sm text-muted-foreground text-center">
              Un code de vérification a été envoyé sur votre WhatsApp. Saisissez-le pour réinitialiser votre code PIN.
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={otpCode}
              onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
              onKeyDown={e => { if (e.key === 'Enter') handleForgotVerify(); }}
              disabled={otpBusy}
              placeholder="Code reçu"
              className="w-40 text-center text-lg tracking-widest rounded-md border bg-background px-3 py-2"
              data-testid="input-pin-reset-otp"
              autoFocus
            />
            {otpError && <p className="text-sm text-destructive text-center">{otpError}</p>}
            <div className="flex items-center gap-3">
              <button
                onClick={() => { setForgotStep('idle'); setOtpCode(''); setOtpError(''); }}
                disabled={otpBusy}
                className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
                data-testid="button-pin-reset-cancel"
              >
                Annuler
              </button>
              <button
                onClick={handleForgotVerify}
                disabled={otpBusy || !otpCode.trim()}
                className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50"
                data-testid="button-pin-reset-verify"
              >
                {otpBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Valider'}
              </button>
            </div>
          </>
        ) : (
          <>
            <PinInput value={pin} onChange={setPin} disabled={verifying || loggingOut || forgotStep === 'sending'} />

            {verifying && <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />}
            {loggingOut && <Loader2 className="w-5 h-5 animate-spin text-destructive" />}
            {error && !loggingOut && (
              <div className="text-center">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}
            {loggingOut && (
              <p className="text-sm text-destructive text-center">Retour à votre compte…</p>
            )}

            <button
              onClick={handleForgotRequest}
              disabled={loggingOut || forgotStep === 'sending'}
              className="text-xs text-primary underline underline-offset-2 hover:opacity-80 transition-opacity disabled:opacity-50"
              data-testid="button-pin-forgot"
            >
              {forgotStep === 'sending' ? 'Envoi du code…' : 'Code PIN oublié ?'}
            </button>
          </>
        )}

        <button
          onClick={exitToPersonal}
          disabled={loggingOut}
          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
          data-testid="button-pin-exit-personal"
        >
          Retour à mon compte
        </button>
      </div>
    </div>
  );
}

// ── Main gate ─────────────────────────────────────────────────────────────────
export default function StaffPinGate({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const dealerQuery = useGetMyDealer({ query: { enabled: isAuthenticated, retry: 1 } as any });
  const myDealer = dealerQuery.data;
  const dealerLoading = (dealerQuery as any).isLoading as boolean;
  const dealerError = (dealerQuery as any).isError as boolean;
  const dealerId: number | null = (myDealer as any)?.id ?? null;

  const [state, setState] = useState<GateState>('init');
  const [staffId, setStaffId] = useState<number | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch staff record for the current user.
  // Invariants (fail-closed gate):
  // - While auth or dealer lookup is still loading, stay in 'init' (blocking spinner).
  // - Only a definitive "no staff record" (404) or unauthenticated user may 'skip'.
  // - Any other failure (network, 5xx, 429) goes to 'error' (blocking, with retry) —
  //   never render portal children on an indeterminate PIN status.
  useEffect(() => {
    if (authLoading) return; // auth still resolving — stay in 'init'
    if (!isAuthenticated || !user?.id) { setState('skip'); return; }
    if (dealerError) { setState('error'); return; }
    if (!dealerId) {
      if (!dealerLoading) setState('skip'); // definitively no dealer → portal's own guards apply
      return; // still loading — stay in 'init'
    }
    let stale = false;
    setState('init');
    // customFetch returns the parsed body on 2xx and throws ApiError (with .status) otherwise.
    (customFetch(`/api/dealers/${dealerId}/staff/me`) as Promise<any>)
      .then((data: any) => {
        if (stale) return;
        if (!data?.id) { setState('skip'); return; }
        setStaffId(data.id);
        setState(data.hasPin ? 'locked' : 'setup');
      })
      .catch((err: any) => {
        if (stale) return;
        // Definitive "no staff record" → gate doesn't apply. Anything else fails closed.
        if (err?.status === 404) { setState('skip'); return; }
        setState('error');
      });
    return () => { stale = true; };
  }, [dealerId, dealerLoading, dealerError, user?.id, isAuthenticated, authLoading, retryTick]);

  // Inactivity timer — only when 'active'
  const resetTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState('locked'), INACTIVITY_MS);
  }, []);

  useEffect(() => {
    if (state !== 'active') {
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }
    resetTimer();
    ACTIVITY_EVENTS.forEach(ev => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach(ev => window.removeEventListener(ev, resetTimer));
    };
  }, [state, resetTimer]);

  if (state === 'init') {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-sm text-muted-foreground">
          Impossible de vérifier votre code PIN. Vérifiez votre connexion puis réessayez.
        </p>
        <button
          onClick={() => { setState('init'); (dealerQuery as any).refetch?.(); setRetryTick(t => t + 1); }}
          className="rounded-md border px-4 py-2 text-sm font-medium hover-elevate"
          data-testid="button-pin-gate-retry"
        >
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <>
      {children}
      {state === 'setup' && dealerId && staffId && (
        <PinSetupScreen
          dealerId={dealerId}
          staffId={staffId}
          onDone={() => setState('active')}
        />
      )}
      {state === 'locked' && dealerId && (
        <PinLockScreen
          dealerId={dealerId}
          userName={user?.name ?? 'Utilisateur'}
          onUnlock={() => { setState('active'); }}
          onReset={() => setState('setup')}
        />
      )}
    </>
  );
}
