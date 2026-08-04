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
      <div className="relative w-full">
        <div className="w-full h-64 sm:h-80 md:h-96 bg-[#040e24] flex flex-col items-center justify-center text-center px-6 gap-4">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white leading-tight">
            Vendez votre véhicule<br className="hidden sm:block" /> simplement
          </h1>
          <p className="text-white/80 text-base sm:text-lg max-w-xl">
            Des milliers d'acheteurs vous attendent sur AutoMoto — la marketplace automobile de Côte d'Ivoire.
          </p>
        </div>
      </div>

      {/* ── Two selling-option cards ──────────────────────────────────── */}
      <section className="py-16 px-6">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8">

          {/* Card 1 — Advertise */}
          <div className="rounded-2xl border border-gray-200 bg-white flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-default">
            <div className="p-10 flex flex-col flex-1 gap-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Option 1</p>
                <h2 className="text-2xl font-extrabold leading-tight text-foreground">Publiez au meilleur prix</h2>
                <p className="text-muted-foreground text-sm mt-2">Créez une annonce et vendez plus cher</p>
              </div>

              <ul className="space-y-3 flex-1">
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3 text-accent" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Touchez plus de 9,5 millions de personnes par mois — 3,5× plus que nos concurrents*</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3 text-accent" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Vendez selon vos conditions, pour une offre qui vous convient</span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 pt-2">
                <Button
                  size="lg"
                  className="w-full h-12 text-base bg-accent text-accent-foreground hover:bg-accent/90 rounded-xl"
                  onClick={() => setLocation('/sell/formulaire')}
                >
                  Déposer une annonce
                </Button>
                <button
                  className="flex items-center justify-center gap-1 text-sm text-accent hover:underline font-medium"
                  onClick={() => setLocation('/sell/formulaire')}
                >
                  Voir les tarifs de publication <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Card 2 — Sell to dealers */}
          <div className="rounded-2xl border border-gray-200 bg-white flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-default">
            <div className="p-10 flex flex-col flex-1 gap-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Option 2</p>
                <h2 className="text-2xl font-extrabold leading-tight text-foreground">Vendez vite aux concessionnaires, gratuitement</h2>
                <p className="text-muted-foreground text-sm mt-2">Vendez en seulement 48 heures**</p>
              </div>

              <ul className="space-y-3 flex-1">
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3 text-foreground" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Des milliers de concessionnaires vérifiés font leur meilleure offre pour votre véhicule</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                    <Check className="w-3 h-3 text-foreground" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Collecte gratuite et paiement le jour même</span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 pt-2">
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full h-12 text-base border border-gray-300 text-foreground hover:bg-gray-50 rounded-xl"
                  onClick={() => setLocation('/dealers')}
                >
                  Vendre gratuitement
                </Button>
                <button
                  className="flex items-center justify-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline font-medium"
                  onClick={() => setLocation('/dealers')}
                >
                  En savoir plus sur la vente à un concessionnaire <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

        </div>
      </section>

      <div className="border-t" />

      {/* ── Pourquoi AutoMoto ─────────────────────────────────────────── */}
      <section className="py-16 px-6 bg-gray-200">
        <div className="max-w-5xl mx-auto">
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

      {/* ── Reviews ──────────────────────────────────────────────────── */}
      <section className="py-16 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-bold mb-2">Ce que disent nos vendeurs</h2>
            <div className="flex items-center justify-center gap-2">
              <div className="flex gap-0.5">
                {[...Array(5)].map((_, i) => (
                  <svg key={i} className="w-5 h-5 text-accent fill-accent" viewBox="0 0 20 20">
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                ))}
              </div>
              <span className="font-semibold text-sm">4.8 / 5</span>
              <span className="text-muted-foreground text-sm">· 2 400+ avis</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {[
              {
                name: "Kouassi Yao",
                location: "Abidjan, Cocody",
                rating: 5,
                text: "J'ai vendu ma Toyota Corolla en moins d'une semaine. Le processus est simple et l'équipe est très réactive. Je recommande vivement AutoMoto !",
                initials: "KY",
              },
              {
                name: "Aminata Diabaté",
                location: "Bouaké",
                rating: 5,
                text: "Excellente plateforme. Mon annonce a reçu des dizaines d'appels dès le premier jour. J'ai obtenu un meilleur prix que ce que j'espérais.",
                initials: "AD",
              },
              {
                name: "Serge Brou",
                location: "Abidjan, Yopougon",
                rating: 4,
                text: "Très bonne expérience. La mise en ligne est rapide et les acheteurs sont sérieux. Je reviendrai certainement pour ma prochaine vente.",
                initials: "SB",
              },
            ].map((review) => (
              <div key={review.name} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 flex flex-col gap-4">
                <div className="flex gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className={`w-4 h-4 ${i < review.rating ? 'text-accent fill-accent' : 'text-gray-200 fill-gray-200'}`} viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed flex-1">"{review.text}"</p>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-accent">{review.initials}</span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold leading-tight">{review.name}</p>
                    <p className="text-xs text-muted-foreground">{review.location}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

    </div>
  );
}
