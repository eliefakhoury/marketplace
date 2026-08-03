import React, { useState, useEffect } from 'react';
import { MapPin, Locate, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CI_CITIES, communesForCity } from '@/data/ivoryCoastLocations';

interface LocationPickerProps {
  value: string;           // stored as "Ville, Commune" or just "Ville"
  onChange: (value: string) => void;
  required?: boolean;
}

function parseLocation(value: string): { ville: string; commune: string } {
  const [ville = '', commune = ''] = value.split(', ');
  return { ville: ville.trim(), commune: commune.trim() };
}

export default function LocationPicker({ value, onChange, required }: LocationPickerProps) {
  const parsed = parseLocation(value);
  const [ville, setVille] = useState(parsed.ville);
  const [commune, setCommune] = useState(parsed.commune);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Keep internal state in sync when value changes externally (e.g. form reset)
  useEffect(() => {
    const p = parseLocation(value);
    setVille(p.ville);
    setCommune(p.commune);
  }, [value]);

  function compose(v: string, c: string) {
    return [v, c].filter(Boolean).join(', ');
  }

  function handleVilleChange(v: string) {
    setVille(v);
    setCommune('');
    onChange(compose(v, ''));
  }

  function handleCommuneChange(c: string) {
    setCommune(c);
    onChange(compose(ville, c));
  }

  async function handleGPS() {
    if (!navigator.geolocation) {
      setGpsError('Géolocalisation non supportée par votre navigateur.');
      return;
    }
    setLocating(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&accept-language=fr`,
            { headers: { 'User-Agent': 'AutoMoto-CI/1.0' } },
          );
          const data = await res.json();
          const addr = data.address ?? {};
          // Try to match a known city
          const detectedCity: string =
            addr.city || addr.town || addr.village || addr.county || '';
          const detectedSuburb: string =
            addr.suburb || addr.neighbourhood || addr.quarter || '';

          // Find best matching CI city (case-insensitive)
          const matchedVille =
            CI_CITIES.find(
              (c) =>
                c !== 'Autre' &&
                detectedCity.toLowerCase().includes(c.toLowerCase()),
            ) ?? '';

          const communes = communesForCity(matchedVille);
          const matchedCommune =
            communes.find((c) =>
              detectedSuburb.toLowerCase().includes(c.toLowerCase()),
            ) ?? '';

          if (matchedVille) {
            setVille(matchedVille);
            setCommune(matchedCommune);
            onChange(compose(matchedVille, matchedCommune));
          } else {
            // Fallback: use raw nominatim string
            const fallback = [detectedCity, detectedSuburb]
              .filter(Boolean)
              .join(', ');
            setVille('Autre');
            setCommune('');
            onChange(fallback || compose('Autre', ''));
          }
        } catch {
          setGpsError('Impossible de déterminer votre position. Sélectionnez manuellement.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setGpsError('Accès à la position refusé. Sélectionnez manuellement.');
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 60000 },
    );
  }

  const communes = communesForCity(ville);

  return (
    <div className="space-y-2">
      {/* GPS button */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full gap-2 text-muted-foreground hover:text-primary"
        onClick={handleGPS}
        disabled={locating}
      >
        {locating ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Locate className="w-4 h-4" />
        )}
        {locating ? 'Localisation en cours…' : 'Utiliser ma position actuelle'}
      </Button>

      {gpsError && (
        <p className="text-xs text-destructive">{gpsError}</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {/* Ville */}
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Ville *</label>
          <Select value={ville} onValueChange={handleVilleChange} required={required}>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner">
                {ville ? (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                    {ville}
                  </span>
                ) : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {CI_CITIES.map((city) => (
                <SelectItem key={city} value={city}>{city}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Commune — only shown when city has sub-areas */}
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Commune / Quartier</label>
          <Select
            value={commune}
            onValueChange={handleCommuneChange}
            disabled={communes.length === 0}
          >
            <SelectTrigger>
              <SelectValue placeholder={communes.length === 0 ? '—' : 'Sélectionner'} />
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {communes.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Hidden native input to satisfy HTML5 required validation */}
      <input
        type="text"
        required={required}
        value={value}
        readOnly
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
    </div>
  );
}
