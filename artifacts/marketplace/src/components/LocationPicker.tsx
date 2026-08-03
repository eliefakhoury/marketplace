import React, { useState, useEffect } from 'react';
import { Locate, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CI_CITIES, communesForCity, nearestCity } from '@/data/ivoryCoastLocations';

interface LocationPickerProps {
  value: string;           // stored as "Ville, Commune" or just "Ville"
  onChange: (value: string) => void;
  required?: boolean;
}

function parseLocation(value: string): { ville: string; commune: string } {
  const parts = value.split(', ');
  return { ville: parts[0]?.trim() ?? '', commune: parts[1]?.trim() ?? '' };
}

export default function LocationPicker({ value, onChange, required }: LocationPickerProps) {
  const parsed = parseLocation(value);
  const [ville, setVille] = useState(parsed.ville);
  const [commune, setCommune] = useState(parsed.commune);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Sync internal state when parent resets value (e.g. form reset)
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

  function handleGPS() {
    if (!navigator.geolocation) {
      setGpsError('Géolocalisation non supportée par votre navigateur.');
      return;
    }
    setLocating(true);
    setGpsError('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        // Offline nearest-city lookup — no external fetch needed
        const city = nearestCity(latitude, longitude);
        if (city) {
          setVille(city);
          setCommune('');
          onChange(compose(city, ''));
        } else {
          setGpsError('Position détectée mais hors de Côte d\'Ivoire. Sélectionnez votre ville manuellement.');
        }
        setLocating(false);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Accès à la position refusé. Autorisez la localisation dans votre navigateur ou sélectionnez manuellement.');
        } else if (err.code === err.TIMEOUT) {
          setGpsError('Délai dépassé. Vérifiez votre signal GPS et réessayez.');
        } else {
          setGpsError('Position indisponible. Sélectionnez votre ville manuellement.');
        }
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 60000, enableHighAccuracy: false },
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
        {locating
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <Locate className="w-4 h-4" />}
        {locating ? 'Localisation en cours…' : 'Utiliser ma position actuelle'}
      </Button>

      {gpsError && (
        <p className="text-xs text-destructive leading-snug">{gpsError}</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {/* Ville */}
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Ville *</label>
          <Select value={ville} onValueChange={handleVilleChange}>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner" />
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

      {/* Hidden input satisfies HTML5 required validation on the form */}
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
