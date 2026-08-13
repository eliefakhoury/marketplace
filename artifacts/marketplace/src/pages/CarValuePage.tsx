import { useState } from 'react';
import { useLocation } from 'wouter';
import { Helmet } from 'react-helmet-async';
import { Calculator, TrendingUp, AlertCircle, ChevronRight, BarChart2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const COMMON_MAKES = [
  'Toyota', 'Honda', 'Renault', 'Peugeot', 'Volkswagen', 'Mercedes-Benz',
  'BMW', 'Hyundai', 'Kia', 'Ford', 'Nissan', 'Mitsubishi', 'Suzuki',
  'Dacia', 'Citroën', 'Opel', 'Fiat', 'Mazda', 'Isuzu', 'Mahindra',
];

type EstimateResult = {
  estimated: number | null;
  min?: number;
  max?: number;
  confidence: 'high' | 'medium' | 'low' | 'none';
  message?: string;
  comparables?: number;
};

const CONFIDENCE_LABELS: Record<string, string> = {
  high: 'Haute fiabilité',
  medium: 'Fiabilité moyenne',
  low: 'Faible fiabilité',
  none: 'Données insuffisantes',
};

const CONFIDENCE_COLORS: Record<string, string> = {
  high: 'bg-green-100 text-green-800 border-green-200',
  medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  low: 'bg-orange-100 text-orange-800 border-orange-200',
  none: 'bg-gray-100 text-gray-600 border-gray-200',
};

function formatXOF(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(n) + ' XOF';
}

export default function CarValuePage() {
  const [, setLocation] = useLocation();

  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [mileage, setMileage] = useState('');
  const [condition, setCondition] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EstimateResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentYear = new Date().getFullYear();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!make.trim() || !model.trim() || !year) {
      setError('Veuillez remplir la marque, le modèle et l\'année.');
      return;
    }

    setLoading(true);
    try {
      const params = new URLSearchParams({
        make: make.trim(),
        model: model.trim(),
        year,
        ...(mileage ? { mileage } : {}),
      });
      const res = await fetch(`/api/listings/value-estimate?${params}`);
      if (!res.ok) throw new Error('Erreur serveur');
      const data: EstimateResult = await res.json();
      setResult(data);
    } catch (err: any) {
      setError('Une erreur est survenue. Veuillez réessayer.');
    } finally {
      setLoading(false);
    }
  }

  // Price range bar calculation
  const rangePercent =
    result && result.estimated != null && result.min != null && result.max != null && result.max !== result.min
      ? Math.round(((result.estimated - result.min) / (result.max - result.min)) * 100)
      : 50;

  return (
    <>
      <Helmet>
        <title>Estimateur de valeur — AutoMoto</title>
        <meta name="description" content="Estimez la valeur marchande de votre véhicule en Côte d'Ivoire basé sur les annonces réelles du marché." />
      </Helmet>

      <div className="min-h-screen bg-background">
        {/* Hero */}
        <div className="bg-gradient-to-br from-primary/10 to-accent/10 border-b">
          <div className="max-w-3xl mx-auto px-4 py-12 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 mb-4">
              <Calculator className="w-7 h-7 text-primary" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">Estimateur de valeur</h1>
            <p className="text-muted-foreground text-lg max-w-xl mx-auto">
              Découvrez la valeur marchande de votre véhicule basée sur les annonces actuelles en Côte d'Ivoire.
            </p>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 py-10 space-y-8">
          {/* Form */}
          <div className="rounded-2xl border bg-card shadow-sm p-6 md:p-8">
            <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-primary" />
              Informations du véhicule
            </h2>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Make */}
                <div className="space-y-1.5">
                  <Label htmlFor="make">Marque *</Label>
                  <Input
                    id="make"
                    list="makes-list"
                    placeholder="ex: Toyota"
                    value={make}
                    onChange={(e) => setMake(e.target.value)}
                    required
                  />
                  <datalist id="makes-list">
                    {COMMON_MAKES.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>

                {/* Model */}
                <div className="space-y-1.5">
                  <Label htmlFor="model">Modèle *</Label>
                  <Input
                    id="model"
                    placeholder="ex: Corolla"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    required
                  />
                </div>

                {/* Year */}
                <div className="space-y-1.5">
                  <Label htmlFor="year">Année *</Label>
                  <Input
                    id="year"
                    type="number"
                    min={1990}
                    max={currentYear}
                    placeholder={String(currentYear - 5)}
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    required
                  />
                </div>

                {/* Mileage */}
                <div className="space-y-1.5">
                  <Label htmlFor="mileage">Kilométrage (km)</Label>
                  <Input
                    id="mileage"
                    type="number"
                    min={0}
                    placeholder="ex: 85000"
                    value={mileage}
                    onChange={(e) => setMileage(e.target.value)}
                  />
                </div>
              </div>

              {/* Condition */}
              <div className="space-y-1.5">
                <Label htmlFor="condition">État du véhicule</Label>
                <Select value={condition} onValueChange={setCondition}>
                  <SelectTrigger id="condition">
                    <SelectValue placeholder="Sélectionner l'état" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="excellent">Excellent</SelectItem>
                    <SelectItem value="good">Bon</SelectItem>
                    <SelectItem value="fair">Correct</SelectItem>
                    <SelectItem value="poor">Mauvais</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 rounded-lg px-4 py-3">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {error}
                </div>
              )}

              <Button
                type="submit"
                className="w-full h-12 text-base font-semibold"
                disabled={loading}
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Calcul en cours…
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Calculator className="w-5 h-5" />
                    Estimer la valeur
                  </span>
                )}
              </Button>
            </form>
          </div>

          {/* Results */}
          {result && (
            <div className="rounded-2xl border bg-card shadow-sm p-6 md:p-8 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-primary" />
                  Résultat de l'estimation
                </h2>
                {result.confidence !== 'none' && (
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-full border ${CONFIDENCE_COLORS[result.confidence]}`}
                  >
                    {CONFIDENCE_LABELS[result.confidence]}
                  </span>
                )}
              </div>

              {result.estimated == null ? (
                /* No data */
                <div className="text-center py-8 space-y-3">
                  <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto">
                    <AlertCircle className="w-7 h-7 text-muted-foreground" />
                  </div>
                  <p className="text-muted-foreground font-medium">
                    {result.message ?? 'Pas assez de données pour cette recherche.'}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Essayez une marque ou un modèle différent, ou élargissez votre recherche.
                  </p>
                </div>
              ) : (
                <>
                  {/* Big estimated value */}
                  <div className="text-center py-4">
                    <p className="text-sm text-muted-foreground mb-1">Valeur estimée</p>
                    <p className="text-4xl font-bold text-primary tracking-tight">
                      {formatXOF(result.estimated)}
                    </p>
                  </div>

                  {/* Price range bar */}
                  {result.min != null && result.max != null && result.min !== result.max && (
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Min : {formatXOF(result.min)}</span>
                        <span>Max : {formatXOF(result.max)}</span>
                      </div>
                      <div className="relative h-3 rounded-full bg-muted overflow-visible">
                        {/* filled range */}
                        <div className="absolute inset-y-0 left-0 right-0 rounded-full bg-muted" />
                        {/* gradient fill from min to max */}
                        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-blue-300 to-primary/60 w-full" />
                        {/* estimated marker */}
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-primary border-2 border-white shadow-md z-10"
                          style={{ left: `${rangePercent}%` }}
                          title={`Estimé : ${formatXOF(result.estimated)}`}
                        />
                      </div>
                      <p className="text-xs text-center text-muted-foreground">
                        Fourchette des prix similaires sur le marché
                      </p>
                    </div>
                  )}

                  {/* Comparables count */}
                  {result.comparables != null && (
                    <p className="text-center text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">{result.comparables}</span>{' '}
                      annonce{result.comparables > 1 ? 's' : ''} similaire{result.comparables > 1 ? 's' : ''} trouvée{result.comparables > 1 ? 's' : ''}
                    </p>
                  )}

                  {/* CTA */}
                  <div className="pt-2 border-t space-y-3">
                    <Button
                      className="w-full h-12 text-base font-semibold bg-accent text-accent-foreground hover:bg-accent/90"
                      onClick={() => setLocation('/sell')}
                    >
                      Vendre ce véhicule
                      <ChevronRight className="w-5 h-5 ml-1" />
                    </Button>

                    {/* Disclaimer */}
                    <p className="text-xs text-center text-muted-foreground">
                      Cette estimation est basée sur les prix du marché actuel en Côte d'Ivoire
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
