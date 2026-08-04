import { useLocation } from 'wouter';
import { useGetSiteSetting } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Camera, FileText, MessageCircle, Shield, Users, Zap, CheckCircle } from 'lucide-react';

const STEPS = [
  {
    icon: Camera,
    title: "Ajoutez vos photos",
    description: "Prenez jusqu'à 15 photos de votre véhicule et rédigez une description claire.",
  },
  {
    icon: FileText,
    title: "Publiez votre annonce",
    description: "Renseignez les informations du véhicule. Votre annonce est en ligne en quelques minutes.",
  },
  {
    icon: MessageCircle,
    title: "Recevez des acheteurs",
    description: "Les acheteurs intéressés vous contactent directement via la messagerie sécurisée.",
  },
];

const BENEFITS = [
  {
    icon: Users,
    title: "Large audience",
    description: "Des milliers d'acheteurs actifs chaque jour sur AutoMoto en Côte d'Ivoire.",
  },
  {
    icon: Zap,
    title: "Mise en ligne rapide",
    description: "Votre annonce est publiée en moins de 5 minutes, directement depuis votre téléphone.",
  },
  {
    icon: Shield,
    title: "Plateforme sécurisée",
    description: "Messagerie intégrée, vendeurs vérifiés et paiements mobiles sécurisés.",
  },
  {
    icon: CheckCircle,
    title: "Sans commission",
    description: "Vous payez uniquement les frais de publication. Aucune commission sur la vente.",
  },
];

export default function SellLandingPage() {
  const [, setLocation] = useLocation();
  const { data: heroBanner } = useGetSiteSetting('sell-dialog-hero');

  return (
    <div className="min-h-screen bg-background">

      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <div className="relative w-full overflow-hidden">
        <img
          src={
            heroBanner?.value
              ? `/api/storage/objects/${heroBanner.value.replace(/^\/objects\//, '')}`
              : 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&h=500&fit=crop&auto=format'
          }
          alt=""
          className="w-full object-cover h-64 sm:h-80 md:h-96"
        />
        {/* Gradient overlay with headline + CTA */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/40 to-black/70 flex flex-col items-center justify-center text-center px-6 gap-4">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white leading-tight">
            Vendez votre véhicule<br className="hidden sm:block" /> simplement
          </h1>
          <p className="text-white/80 text-base sm:text-lg max-w-xl">
            Des milliers d'acheteurs vous attendent sur AutoMoto — la marketplace automobile de Côte d'Ivoire.
          </p>
          <Button
            size="lg"
            className="mt-2 h-12 px-8 text-base bg-accent text-accent-foreground hover:bg-accent/90 shadow-lg"
            onClick={() => setLocation('/sell/formulaire')}
          >
            Vendre mon véhicule
          </Button>
        </div>
      </div>

      {/* ── Comment ça marche ─────────────────────────────────────────── */}
      <section className="py-16 px-6">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-2xl font-bold text-center mb-2">Comment ça marche ?</h2>
          <p className="text-center text-muted-foreground mb-12">Trois étapes simples pour vendre votre véhicule</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <div key={step.title} className="flex flex-col items-center text-center gap-4">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-2xl bg-accent/10 flex items-center justify-center">
                      <Icon className="w-7 h-7 text-accent" />
                    </div>
                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-accent text-accent-foreground text-xs font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-semibold text-base mb-1">{step.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{step.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="border-t" />

      {/* ── Pourquoi AutoMoto ─────────────────────────────────────────── */}
      <section className="py-16 px-6 bg-muted/30">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-2xl font-bold text-center mb-2">Pourquoi choisir AutoMoto ?</h2>
          <p className="text-center text-muted-foreground mb-12">La solution la plus simple pour vendre votre véhicule en Côte d'Ivoire</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {BENEFITS.map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="bg-background rounded-xl border p-6 flex gap-4 items-start shadow-sm">
                  <div className="w-10 h-10 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5 text-accent" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm mb-1">{b.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">{b.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Bottom CTA ───────────────────────────────────────────────── */}
      <section className="py-16 px-6 text-center">
        <div className="max-w-xl mx-auto flex flex-col items-center gap-4">
          <h2 className="text-2xl font-bold">Prêt à vendre votre véhicule ?</h2>
          <p className="text-muted-foreground">Déposez votre annonce maintenant — c'est rapide et simple.</p>
          <Button
            size="lg"
            className="h-12 px-10 text-base bg-accent text-accent-foreground hover:bg-accent/90 mt-2"
            onClick={() => setLocation('/sell/formulaire')}
          >
            Vendre mon véhicule
          </Button>
        </div>
      </section>

    </div>
  );
}
