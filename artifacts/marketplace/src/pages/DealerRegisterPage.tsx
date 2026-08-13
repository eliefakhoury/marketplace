import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useCreateDealer } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Building2, MapPin, Phone, Mail, FileText, Loader2, CheckCircle2, ChevronRight, Info } from 'lucide-react';

export default function DealerRegisterPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createDealer = useCreateDealer();

  const [form, setForm] = useState({
    name:          '',
    city:          '',
    address:       '',
    phone:         '',
    email:         '',
    licenseNumber: '',
    description:   '',
  });
  const [submitted, setSubmitted] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [k]: e.target.value }));

  const valid = form.name.trim().length >= 2 && form.city.trim() && form.address.trim() && form.phone.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || createDealer.isPending) return;
    try {
      await createDealer.mutateAsync({
        data: {
          name:          form.name.trim(),
          city:          form.city.trim(),
          address:       form.address.trim(),
          phone:         form.phone.trim(),
          email:         form.email.trim() || undefined,
          licenseNumber: form.licenseNumber.trim() || undefined,
          description:   form.description.trim() || undefined,
        },
      });
      setSubmitted(true);
    } catch (err: any) {
      const msg = err?.data?.error ?? err?.message ?? 'Une erreur est survenue.';
      if (err?.status === 409) {
        toast({ title: 'Compte concessionnaire déjà existant', description: 'Votre compte est déjà associé à un espace concessionnaire.', variant: 'destructive' });
      } else {
        toast({ title: 'Erreur lors de l\'inscription', description: msg, variant: 'destructive' });
      }
    }
  };

  if (submitted) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold">Demande envoyée !</h1>
          <p className="text-muted-foreground leading-relaxed">
            Votre demande d'espace concessionnaire a bien été reçue. Notre équipe l'examinera dans les plus brefs délais.
            Vous serez notifié par email dès que votre compte sera approuvé.
          </p>
          <div className="bg-muted/50 border border-border rounded-xl p-4 text-left text-sm text-muted-foreground space-y-1.5">
            <p className="font-medium text-foreground">Prochaines étapes :</p>
            <p>1. Vérification de votre dossier par notre équipe (24 – 48 h)</p>
            <p>2. Notification par email à l'adresse fournie</p>
            <p>3. Accès à votre tableau de bord dès l'approbation</p>
          </div>
          <Button className="w-full" onClick={() => setLocation('/')}>
            Retour à l'accueil
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-10 max-w-xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="w-11 h-11 rounded-xl bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
          <Building2 className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold leading-tight">Devenir concessionnaire</h1>
          <p className="text-sm text-muted-foreground">Créez votre vitrine professionnelle sur AutoMoto</p>
        </div>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl px-4 py-3 mb-6 text-sm text-blue-700 dark:text-blue-300">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>Après inscription, votre demande est examinée par notre équipe sous 24 à 48 heures. Une notification vous sera envoyée dès l'approbation.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Section: Identité */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3 bg-muted/40 border-b border-border">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Identité professionnelle</p>
          </div>
          <div className="p-5 space-y-4">
            {/* Business name */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1">
                Nom de la concession <span className="text-destructive">*</span>
              </label>
              <Input
                value={form.name}
                onChange={set('name')}
                placeholder="Ex : AutoMoto Abidjan"
                required
                minLength={2}
                autoCapitalize="words"
                className="text-sm"
              />
            </div>

            {/* License number */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                Numéro d'autorisation / licence
                <span className="text-[10px] text-muted-foreground font-normal">(optionnel)</span>
              </label>
              <Input
                value={form.licenseNumber}
                onChange={set('licenseNumber')}
                placeholder="Ex : RC-ABJ-2024-12345"
                className="text-sm"
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Description de la concession
                <span className="text-[10px] text-muted-foreground font-normal ml-1">(optionnel)</span>
              </label>
              <textarea
                value={form.description}
                onChange={set('description')}
                rows={3}
                placeholder="Décrivez votre activité, vos spécialités, vos services…"
                autoCapitalize="sentences"
                className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>
        </div>

        {/* Section: Localisation */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3 bg-muted/40 border-b border-border">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <MapPin className="w-3 h-3" />Localisation
            </p>
          </div>
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1">
                Ville <span className="text-destructive">*</span>
              </label>
              <Input
                value={form.city}
                onChange={set('city')}
                placeholder="Ex : Abidjan"
                required
                autoCapitalize="words"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1">
                Adresse complète <span className="text-destructive">*</span>
              </label>
              <Input
                value={form.address}
                onChange={set('address')}
                placeholder="Ex : Boulevard de Marseille, Zone 4"
                required
                autoCapitalize="sentences"
                className="text-sm"
              />
            </div>
          </div>
        </div>

        {/* Section: Contact */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3 bg-muted/40 border-b border-border">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Phone className="w-3 h-3" />Contact
            </p>
          </div>
          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1">
                Numéro de téléphone <span className="text-destructive">*</span>
              </label>
              <Input
                value={form.phone}
                onChange={set('phone')}
                placeholder="Ex : +225 07 00 00 00 00"
                required
                type="tel"
                inputMode="tel"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                Adresse email professionnelle
                <span className="text-[10px] text-muted-foreground font-normal">(optionnel)</span>
              </label>
              <Input
                value={form.email}
                onChange={set('email')}
                placeholder="contact@ma-concession.ci"
                type="email"
                inputMode="email"
                className="text-sm"
              />
            </div>
          </div>
        </div>

        {/* Submit */}
        <Button
          type="submit"
          disabled={!valid || createDealer.isPending}
          className="w-full h-12 text-base font-semibold gap-2"
        >
          {createDealer.isPending
            ? <><Loader2 className="w-4 h-4 animate-spin" />Envoi en cours…</>
            : <><span>Envoyer ma demande</span><ChevronRight className="w-4 h-4" /></>
          }
        </Button>

        <p className="text-xs text-muted-foreground text-center">
          En soumettant ce formulaire, vous acceptez que votre profil soit examiné par notre équipe avant activation.
        </p>
      </form>
    </div>
  );
}
