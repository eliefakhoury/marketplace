import React, { useState } from 'react';
import { useLocation } from 'wouter';
import {
  Car, Building2, ArrowRight, CheckCircle2,
  Loader2, ShieldCheck, AlertTriangle, User,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

const PARTICULIER_PERKS = [
  'Publiez vos véhicules à vendre',
  'Sauvegardez vos annonces favorites',
  'Contactez les vendeurs directement',
  'Gérez vos annonces depuis votre compte',
];

const CONCESSIONNAIRE_PERKS = [
  'Vitrine professionnelle en ligne',
  'Gestion illimitée de votre inventaire',
  'Statistiques de performance',
  'Gestion de votre équipe de vente',
];

type Step = 'name' | 'verifying' | 'result' | 'account_type';
type VerifyResult = { matched: boolean; registeredName?: string; skipped?: boolean } | null;

export default function OnboardingPage() {
  const [, setLocation] = useLocation();
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  // Force back to name step if the user has a name but it didn't match the registry
  const [step, setStep] = useState<Step>(
    user?.name && user?.phoneNameMatched !== false ? 'account_type' : 'name'
  );
  const [name, setName] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult>(null);

  const token = localStorage.getItem('automoto_token') ?? '';

  // ── Step 1: submit name → save + run mobile registry check ──────────────
  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setSaving(true);
    setStep('verifying');

    try {
      const res = await fetch('/api/users/me/verify-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: trimmed }),
      });

      if (!res.ok) {
        throw new Error('save_failed');
      }

      const data = await res.json() as VerifyResult;
      setVerifyResult(data);

      // Refresh auth context so user.name is populated everywhere
      queryClient.invalidateQueries();

      // If skipped (API not configured yet) advance straight to account type
      if (data?.skipped) {
        setStep('account_type');
      } else {
        setStep('result');
      }
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder votre nom. Réessayez.', variant: 'destructive' });
      setStep('name');
    } finally {
      setSaving(false);
    }
  };

  // ── Shared header ────────────────────────────────────────────────────────
  function Header({ subtitle }: { subtitle: string }) {
    return (
      <div className="text-center pt-14 pb-8 px-4">
        <div className="inline-flex items-center gap-1 text-3xl font-bold mb-4">
          <span className="text-primary">Auto</span>
          <span className="text-accent">Moto</span>
        </div>
        <p className="text-muted-foreground text-base max-w-sm mx-auto">{subtitle}</p>
      </div>
    );
  }

  // ── Step indicator ───────────────────────────────────────────────────────
  const STEPS = ['Votre nom', 'Vérification', 'Type de compte'];
  const stepIndex = step === 'name' ? 0 : step === 'verifying' || step === 'result' ? 1 : 2;

  function StepBar() {
    return (
      <div className="flex items-center justify-center gap-2 mb-8 px-4">
        {STEPS.map((label, i) => (
          <React.Fragment key={label}>
            <div className="flex flex-col items-center gap-1">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                i < stepIndex ? 'bg-primary text-white'
                  : i === stepIndex ? 'bg-primary text-white ring-4 ring-primary/20'
                    : 'bg-gray-100 text-gray-400'
              }`}>
                {i < stepIndex ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
              </div>
              <span className={`text-[10px] font-medium whitespace-nowrap ${i === stepIndex ? 'text-primary' : 'text-gray-400'}`}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-0.5 mb-4 rounded-full transition-all ${i < stepIndex ? 'bg-primary' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
    );
  }

  // ── Step: name entry ─────────────────────────────────────────────────────
  if (step === 'name') {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header subtitle="Créons votre profil" />
        <div className="flex-1 flex flex-col items-center px-4 pb-16">
          <div className="w-full max-w-sm">
            <StepBar />
            <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <User className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h2 className="font-semibold text-base text-foreground">Votre nom complet</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Tel qu'il apparaît sur votre pièce d'identité</p>
                </div>
              </div>

              <form onSubmit={handleNameSubmit} className="space-y-4">
                <Input
                  autoFocus
                  placeholder="Prénom et nom"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="text-base"
                />
                <Button
                  type="submit"
                  className="w-full gap-2"
                  disabled={!name.trim() || saving}
                >
                  {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</> : <>Continuer <ArrowRight className="w-4 h-4" /></>}
                </Button>
              </form>

              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                Votre nom sera utilisé pour vérifier votre identité lors des transactions.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: verifying (loading) ─────────────────────────────────────────────
  if (step === 'verifying') {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header subtitle="Vérification en cours…" />
        <div className="flex-1 flex flex-col items-center px-4 pb-16">
          <div className="w-full max-w-sm">
            <StepBar />
            <div className="bg-card border border-border rounded-2xl p-8 shadow-sm flex flex-col items-center gap-5 text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">Vérification de votre identité</p>
                <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                  Nous vérifions que le numéro <span className="font-medium text-gray-700">{user?.phone}</span> est bien enregistré au nom de <span className="font-medium text-gray-700">{name}</span>.
                </p>
              </div>
              <div className="space-y-2 w-full">
                {['Consultation du registre des abonnés', 'Correspondance avec le nom fourni'].map(s => (
                  <div key={s} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
                    {s}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: result ─────────────────────────────────────────────────────────
  if (step === 'result' && verifyResult) {
    const matched = verifyResult.matched;
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header subtitle={matched ? 'Numéro confirmé !' : 'Vérification transmise'} />
        <div className="flex-1 flex flex-col items-center px-4 pb-16">
          <div className="w-full max-w-sm">
            <StepBar />
            <div className="bg-card border border-border rounded-2xl p-8 shadow-sm flex flex-col items-center gap-5 text-center">
              {matched ? (
                <>
                  <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center">
                    <ShieldCheck className="w-8 h-8 text-emerald-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-emerald-800">Numéro vérifié</p>
                    <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                      Le numéro {user?.phone} est bien enregistré
                      {verifyResult.registeredName ? ` au nom de ${verifyResult.registeredName}` : ' à votre nom'}.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
                    <AlertTriangle className="w-8 h-8 text-red-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-red-800">Nom introuvable</p>
                    <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
                      Le numéro <span className="font-medium text-gray-700">{user?.phone}</span> n'est pas enregistré au nom de <span className="font-medium text-gray-700">{name}</span>.
                      {verifyResult.registeredName && (
                        <> Le registre indique le nom <span className="font-medium text-gray-700">«&nbsp;{verifyResult.registeredName}&nbsp;»</span>.</>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground mt-2">
                      Veuillez saisir le nom exact tel qu'il apparaît sur votre pièce d'identité.
                    </p>
                  </div>
                </>
              )}

              {matched ? (
                <Button className="w-full gap-2" onClick={() => setStep('account_type')}>
                  Continuer <ArrowRight className="w-4 h-4" />
                </Button>
              ) : (
                <Button variant="outline" className="w-full gap-2" onClick={() => { setName(''); setStep('name'); }}>
                  Réessayer avec un autre nom
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Step: account type (existing) ────────────────────────────────────────
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header subtitle="Comment souhaitez-vous utiliser AutoMoto ?" />
      <div className="flex-1 flex flex-col items-center px-4 pb-16">
        <div className="w-full max-w-3xl">
          <StepBar />
          <div className="grid md:grid-cols-2 gap-6">

            {/* Particulier */}
            <button
              onClick={() => setLocation('/')}
              className="group text-left bg-card border-2 border-border hover:border-primary rounded-2xl p-8 transition-all duration-200 hover:shadow-xl flex flex-col gap-6"
            >
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Car className="w-7 h-7 text-primary" />
                </div>
                <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-1">Particulier</h2>
                <p className="text-muted-foreground text-sm">Je cherche ou vends un véhicule à titre personnel</p>
              </div>
              <ul className="space-y-2">
                {PARTICULIER_PERKS.map(perk => (
                  <li key={perk} className="flex items-center gap-2 text-sm text-foreground">
                    <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />{perk}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-2">
                <div className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-center group-hover:bg-primary/90 transition-colors">
                  Continuer comme particulier
                </div>
              </div>
            </button>

            {/* Concessionnaire */}
            <button
              onClick={() => setLocation('/dealer/register')}
              className="group text-left bg-card border-2 border-border hover:border-accent rounded-2xl p-8 transition-all duration-200 hover:shadow-xl flex flex-col gap-6"
            >
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-xl bg-accent/10 flex items-center justify-center">
                  <Building2 className="w-7 h-7 text-accent" />
                </div>
                <ArrowRight className="w-5 h-5 text-muted-foreground group-hover:text-accent group-hover:translate-x-1 transition-all" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-1">Concessionnaire</h2>
                <p className="text-muted-foreground text-sm">Je suis un professionnel de l'automobile</p>
              </div>
              <ul className="space-y-2">
                {CONCESSIONNAIRE_PERKS.map(perk => (
                  <li key={perk} className="flex items-center gap-2 text-sm text-foreground">
                    <CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0" />{perk}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-2">
                <div className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-center group-hover:bg-accent/90 transition-colors">
                  Créer mon espace concessionnaire
                </div>
              </div>
            </button>

          </div>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground pb-8 px-4">
        Vous pourrez toujours changer de type de compte depuis vos paramètres.
      </p>
    </div>
  );
}
