import React from 'react';
import { useLocation } from 'wouter';
import { Car, Building2, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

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

export default function OnboardingPage() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();

  const greeting = user?.name
    ? `Bienvenue, ${user.name} !`
    : `Bienvenue sur AutoMoto !`;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="text-center pt-16 pb-10 px-4">
        <div className="inline-flex items-center gap-1 text-3xl font-bold mb-4">
          <span className="text-primary">Auto</span>
          <span className="text-accent">Moto</span>
        </div>
        <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-3">
          {greeting}
        </h1>
        <p className="text-muted-foreground text-lg max-w-md mx-auto">
          Comment souhaitez-vous utiliser AutoMoto ?
        </p>
      </div>

      {/* Cards */}
      <div className="flex-1 flex items-start justify-center px-4 pb-16">
        <div className="grid md:grid-cols-2 gap-6 w-full max-w-3xl">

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
              <p className="text-muted-foreground text-sm">
                Je cherche ou vends un véhicule à titre personnel
              </p>
            </div>

            <ul className="space-y-2">
              {PARTICULIER_PERKS.map((perk) => (
                <li key={perk} className="flex items-center gap-2 text-sm text-foreground">
                  <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />
                  {perk}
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
              <p className="text-muted-foreground text-sm">
                Je suis un professionnel de l'automobile
              </p>
            </div>

            <ul className="space-y-2">
              {CONCESSIONNAIRE_PERKS.map((perk) => (
                <li key={perk} className="flex items-center gap-2 text-sm text-foreground">
                  <CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0" />
                  {perk}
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

      <p className="text-center text-xs text-muted-foreground pb-8 px-4">
        Vous pourrez toujours changer de type de compte depuis vos paramètres.
      </p>
    </div>
  );
}
