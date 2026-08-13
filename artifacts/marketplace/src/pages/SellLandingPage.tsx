import { Link, useLocation } from 'wouter';
import { useGetSiteSetting } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Shield, Users, Zap, CheckCircle, ChevronRight, ChevronLeft, Check, Tag, Gavel, Building2 } from 'lucide-react';
import SeoHead from '@/components/SeoHead';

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
    title: "Annonces vérifiées",
    description: "Chaque annonce est contrôlée avant publication pour garantir la qualité.",
  },
];

const REVIEWS = [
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
];

const REVIEW_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "name": "AutoMoto",
  "url": "https://automoto.ci",
  "description": "Marketplace automobile en Côte d'Ivoire — achetez et vendez des véhicules en toute simplicité.",
  "areaServed": "CI",
  "aggregateRating": {
    "@type": "AggregateRating",
    "ratingValue": "4.8",
    "reviewCount": "2400",
    "bestRating": "5",
    "worstRating": "1",
  },
  "review": REVIEWS.map((r) => ({
    "@type": "Review",
    "author": { "@type": "Person", "name": r.name },
    "reviewRating": {
      "@type": "Rating",
      "ratingValue": String(r.rating),
      "bestRating": "5",
    },
    "reviewBody": r.text,
  })),
};

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`w-4 h-4 ${filled ? 'text-accent fill-accent' : 'text-gray-200 fill-gray-200'}`}
      viewBox="0 0 20 20"
    >
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
    </svg>
  );
}

const HERO_BG_DEFAULT   = '#040e24';
const HERO_H1_DEFAULT   = "Vendez votre véhicule simplement";
const HERO_SUB_DEFAULT  = "Des milliers d'acheteurs vous attendent sur AutoMoto — la marketplace automobile de Côte d'Ivoire.";

export default function SellLandingPage() {
  const { data: bgData }  = useGetSiteSetting('sell_hero_bg_color',  { query: { retry: false } as any });
  const { data: h1Data }  = useGetSiteSetting('sell_hero_headline',  { query: { retry: false } as any });
  const { data: subData } = useGetSiteSetting('sell_hero_subtitle',  { query: { retry: false } as any });
  const { data: imgData } = useGetSiteSetting('sell_hero_image',     { query: { retry: false } as any });

  const heroBg  = bgData?.value  || HERO_BG_DEFAULT;
  const heroH1  = h1Data?.value  || HERO_H1_DEFAULT;
  const heroSub = subData?.value || HERO_SUB_DEFAULT;
  const heroImg = imgData?.value
    ? `/api/storage/objects/${imgData.value.replace(/^\/objects\//, '')}`
    : null;

  return (
    <div className="min-h-screen bg-background">
      <SeoHead
        title="Vendez votre véhicule en Côte d'Ivoire"
        description="Déposez votre annonce automobile gratuitement sur AutoMoto et touchez des milliers d'acheteurs en Côte d'Ivoire. Vendez vite, au meilleur prix."
        canonicalPath="/sell"
      />

      {/* JSON-LD structured data for reviews */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(REVIEW_JSON_LD) }}
      />

      {/* ── Hero ────────────────────────────────────────────────────── */}
      <div className="relative w-full">
        <div
          className="w-full h-64 sm:h-80 md:h-96 flex flex-col items-center justify-center text-center px-6 gap-4 relative"
          style={{
            backgroundColor: heroBg,
            ...(heroImg ? { backgroundImage: `url(${heroImg})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}),
          }}
        >
          {heroImg && <div className="absolute inset-0 bg-black/50" />}
          <h1 className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">
            {heroH1}
          </h1>
          <p className="relative text-white/80 text-base sm:text-lg max-w-xl">
            {heroSub}
          </p>
        </div>
      </div>

      {/* ── Three selling-option cards ─────────────────────────────────── */}
      <section className="py-10 px-4 sm:px-6">
        <div className="max-w-[1320px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">

          {/* Card 1 — Advertise */}
          <div className="rounded-2xl border border-gray-200 bg-white flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-default">
            <div className="p-5 sm:p-10 flex flex-col flex-1 gap-8">
              <div>
                <div className="w-20 h-20 rounded-xl bg-gray-100 flex items-center justify-center mb-4 mx-auto">
                  <Tag className="w-10 h-10 text-blue-400" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3 text-center">Option 1</p>
                <h2 className="text-xl sm:text-2xl font-extrabold leading-tight text-foreground text-center">
                  Publiez au meilleur prix
                </h2>
                <p className="text-muted-foreground text-sm mt-2 text-center">Créez une annonce et vendez plus cher</p>
              </div>

              <ul className="space-y-3 flex-1">
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-accent" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Touchez plus de 9,5 millions de personnes par mois — 3,5× plus que nos concurrents*</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-accent" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Vendez selon vos conditions, pour une offre qui vous convient</span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 pt-2">
                <Link href="/sell/formulaire">
                  <Button
                    size="lg"
                    className="w-full h-12 text-base bg-accent text-accent-foreground hover:bg-accent/90 border-transparent rounded-xl"
                  >
                    Déposer une annonce
                  </Button>
                </Link>
                <Link
                  href="/sell/formulaire"
                  className="flex items-center justify-center gap-1 text-sm text-accent hover:underline font-medium"
                >
                  Voir les tarifs de publication <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {/* Card 2 — Sell to dealers */}
          <div className="rounded-2xl border border-gray-200 bg-white flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-default">
            <div className="p-5 sm:p-10 flex flex-col flex-1 gap-8">
              <div>
                <div className="w-20 h-20 rounded-xl bg-gray-100 flex items-center justify-center mb-4 mx-auto">
                  <Building2 className="w-10 h-10 text-blue-400" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 text-center">Option 2</p>
                <h2 className="text-xl sm:text-2xl font-extrabold leading-tight text-foreground text-center">
                  Vendez vite aux concessionnaires
                </h2>
                <p className="text-muted-foreground text-sm mt-2 text-center">Vendez en seulement 48 heures**</p>
              </div>

              <ul className="space-y-3 flex-1">
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-foreground" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Des milliers de concessionnaires vérifiés font leur meilleure offre pour votre véhicule</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-foreground" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Collecte gratuite et paiement le jour même</span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 pt-2">
                <Link href="/sell/concessionnaire">
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full h-12 text-base border border-gray-300 text-foreground hover:bg-gray-50 rounded-xl"
                  >
                    Vendre au concessionnaire
                  </Button>
                </Link>
                <Link
                  href="/sell/concessionnaire"
                  className="flex items-center justify-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline font-medium"
                >
                  En savoir plus sur la vente à un concessionnaire <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {/* Card 3 — Auction */}
          <div className="rounded-2xl border border-gray-200 bg-white flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-default">
            <div className="p-5 sm:p-10 flex flex-col flex-1 gap-8">
              <div>
                <div className="w-20 h-20 rounded-xl bg-amber-50 flex items-center justify-center mb-4 mx-auto">
                  <Gavel className="w-10 h-10 text-amber-500" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-widest text-amber-500 mb-3 text-center">Option 3</p>
                <h2 className="text-xl sm:text-2xl font-extrabold leading-tight text-foreground text-center">
                  Vendez par enchère
                </h2>
                <p className="text-muted-foreground text-sm mt-2 text-center">Laissez les acheteurs enchérir pour le meilleur prix</p>
              </div>

              <ul className="space-y-3 flex-1">
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-amber-600" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Fixez un prix de départ et laissez la concurrence faire monter les offres</span>
                </li>
                <li className="flex gap-3 items-start">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <Check className="w-3 h-3 text-amber-600" />
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground">Prix de réserve confidentiel — vendez uniquement si le meilleur prix vous convient</span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 pt-2">
                <Link href="/sell/enchere">
                  <Button
                    size="lg"
                    className="w-full h-12 text-base bg-amber-500 text-white hover:bg-amber-600 border-transparent rounded-xl"
                  >
                    Lancer une enchère
                  </Button>
                </Link>
                <Link
                  href="/encheres"
                  className="flex items-center justify-center gap-1 text-sm text-amber-600 hover:underline font-medium"
                >
                  Voir les enchères en cours <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

        </div>
      </section>

      <div className="border-t" />

      {/* ── Pourquoi AutoMoto ─────────────────────────────────────────── */}
      <section className="py-10 px-4 sm:px-6 bg-[#e8e8e8]">
        <div className="max-w-[1320px] mx-auto">
          <h2 className="text-2xl font-bold text-center mb-2">Pourquoi choisir AutoMoto ?</h2>
          <p className="text-center text-muted-foreground mb-8">La solution la plus simple pour vendre votre véhicule en Côte d'Ivoire</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 sm:auto-rows-fr gap-4">
            {BENEFITS.map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="bg-background rounded-xl border p-4 sm:p-6 flex gap-4 items-start shadow-sm h-full">
                  <div className="w-10 h-10 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0" aria-hidden="true">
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
      <section className="py-10 sm:py-16 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-bold mb-2">Ce que disent nos vendeurs</h2>
            <div className="flex items-center justify-center gap-2">
              <div className="flex gap-0.5" aria-label="4.8 étoiles sur 5" role="img">
                {[...Array(5)].map((_, i) => (
                  <StarIcon key={i} filled={true} />
                ))}
              </div>
              <span className="font-semibold text-sm">4.8 / 5</span>
              <span className="text-muted-foreground text-sm">· 2 400+ avis</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {REVIEWS.map((review) => (
              <article key={review.name} className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 sm:p-6 flex flex-col gap-4">
                <div className="flex gap-0.5" aria-label={`${review.rating} étoiles sur 5`} role="img">
                  {[...Array(5)].map((_, i) => (
                    <StarIcon key={i} filled={i < review.rating} />
                  ))}
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed flex-1">"{review.text}"</p>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-accent/15 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <span className="text-xs font-bold text-accent">{review.initials}</span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold leading-tight">{review.name}</p>
                    <p className="text-xs text-muted-foreground">{review.location}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

    </div>
  );
}
