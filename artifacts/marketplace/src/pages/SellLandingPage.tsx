import { useLocation } from 'wouter';
import { useGetSiteSetting } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Shield, Users, Zap, CheckCircle, ChevronRight, Check } from 'lucide-react';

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

      {/* ── Two selling-option cards ──────────────────────────────────── */}
      <section className="py-14 px-6">
        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* Card 1 — Advertise */}
          <div className="rounded-2xl border bg-background shadow-sm flex flex-col overflow-hidden">
            {/* Coloured top strip */}
            <div className="h-2 bg-accent" />
            <div className="p-7 flex flex-col flex-1 gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-1">Option 1</p>
                <h2 className="text-xl font-bold leading-snug">Advertise for the best price</h2>
                <p className="text-muted-foreground text-sm mt-1">Create an advert and sell for more money</p>
              </div>

              <ul className="space-y-2.5 flex-1">
                <li className="flex gap-2.5 items-start text-sm">
                  <Check className="w-4 h-4 text-accent mt-0.5 flex-shrink-0" />
                  <span>Advertise to over 9.5 million people each month — 3.5× more than our competitors*</span>
                </li>
                <li className="flex gap-2.5 items-start text-sm">
                  <Check className="w-4 h-4 text-accent mt-0.5 flex-shrink-0" />
                  <span>Sell on your terms, for an offer you like</span>
                </li>
              </ul>

              <div className="flex flex-col gap-2 pt-2">
                <Button
                  className="w-full bg-accent text-accent-foreground hover:bg-accent/90"
                  onClick={() => setLocation('/sell/formulaire')}
                >
                  Start an advert
                </Button>
                <button
                  className="flex items-center justify-center gap-1 text-sm text-accent hover:underline font-medium"
                  onClick={() => setLocation('/sell/formulaire')}
                >
                  See advertising prices <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Card 2 — Sell to dealers */}
          <div className="rounded-2xl border bg-background shadow-sm flex flex-col overflow-hidden">
            <div className="h-2 bg-foreground" />
            <div className="p-7 flex flex-col flex-1 gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-1">Option 2</p>
                <h2 className="text-xl font-bold leading-snug">Sell fast to dealers for free</h2>
                <p className="text-muted-foreground text-sm mt-1">Sell in as little as 48 hours**</p>
              </div>

              <ul className="space-y-2.5 flex-1">
                <li className="flex gap-2.5 items-start text-sm">
                  <Check className="w-4 h-4 text-foreground mt-0.5 flex-shrink-0" />
                  <span>Let thousands of verified dealers make their highest offer for your vehicle</span>
                </li>
                <li className="flex gap-2.5 items-start text-sm">
                  <Check className="w-4 h-4 text-foreground mt-0.5 flex-shrink-0" />
                  <span>Free collection and same-day payment</span>
                </li>
              </ul>

              <div className="flex flex-col gap-2 pt-2">
                <Button
                  variant="outline"
                  className="w-full border-foreground text-foreground hover:bg-foreground hover:text-background"
                  onClick={() => setLocation('/dealers')}
                >
                  Sell for free
                </Button>
                <button
                  className="flex items-center justify-center gap-1 text-sm text-foreground hover:underline font-medium"
                  onClick={() => setLocation('/dealers')}
                >
                  Learn more about selling to a dealer <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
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
