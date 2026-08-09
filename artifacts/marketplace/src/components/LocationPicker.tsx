import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { MapPin, Loader2, Check, X } from 'lucide-react';

interface LocationPickerProps {
  initialLat?: number | null;
  initialLng?: number | null;
  address?: string | null;
  city?: string | null;
  onConfirm: (lat: number, lng: number, resolvedAddress?: string, resolvedCity?: string) => void;
}

// Default centre: Abidjan
const DEFAULT_LAT = 5.3599517;
const DEFAULT_LNG = -4.0082563;

export default function LocationPicker({ initialLat, initialLng, address, city, onConfirm }: LocationPickerProps) {
  const [open, setOpen] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [pending, setPending] = useState<{ lat: number; lng: number } | null>(null);
  const [saved, setSaved] = useState<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null ? { lat: initialLat, lng: initialLng } : null
  );

  const mapRef   = useRef<HTMLDivElement>(null);
  const mapInst  = useRef<any>(null);
  const markerRef = useRef<any>(null);

  // Build a pin DivIcon (avoids bundler image-URL issues with L.Icon.Default)
  function pinIcon(L: any) {
    return L.divIcon({
      html: `<div style="
        width:22px;height:22px;
        background:#f59e0b;
        border-radius:50% 50% 50% 0;
        transform:rotate(-45deg);
        border:3px solid #fff;
        box-shadow:0 2px 8px rgba(0,0,0,.35);
      "></div>`,
      className: '',
      iconSize:   [22, 22],
      iconAnchor: [11, 22],
      popupAnchor:[0, -24],
    });
  }

  // Geocode the dealer's address via OpenCage
  async function geocodeAddress(): Promise<{ lat: number; lng: number } | null> {
    const key   = import.meta.env.VITE_OPENCAGE_API_KEY as string | undefined;
    const query = [address, city].filter(Boolean).join(', ');
    if (!key || !query) return null;
    try {
      const r = await fetch(
        `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(query)}&key=${key}&limit=1`
      );
      const j = await r.json();
      const g = j?.results?.[0]?.geometry;
      if (g?.lat != null) return { lat: g.lat, lng: g.lng };
    } catch {}
    return null;
  }

  // Reverse geocode coordinates → human-readable address + city
  async function reverseGeocode(lat: number, lng: number): Promise<{ address?: string; city?: string }> {
    const key = import.meta.env.VITE_OPENCAGE_API_KEY as string | undefined;
    if (!key) return {};
    try {
      const r = await fetch(
        `https://api.opencagedata.com/geocode/v1/json?q=${lat}+${lng}&key=${key}&limit=1`
      );
      const j = await r.json();
      const result = j?.results?.[0];
      if (!result) return {};
      const comp = result.components ?? {};
      const resolvedCity =
        comp.city ?? comp.town ?? comp.village ?? comp.county ?? comp.state_district ?? undefined;
      // Build a street-level address; fall back to OpenCage's formatted string minus the country
      const street = [comp.road, comp.neighbourhood ?? comp.suburb ?? comp.quarter]
        .filter(Boolean).join(', ');
      const formatted: string = result.formatted ?? '';
      const resolvedAddress = street || formatted.split(',').slice(0, 2).join(',').trim() || undefined;
      return { address: resolvedAddress, city: resolvedCity };
    } catch {}
    return {};
  }

  useEffect(() => {
    if (!open) return;

    let L: any;
    (async () => {
      L = await import('leaflet');

      if (mapInst.current) return; // already initialised
      if (!mapRef.current) return;

      // Determine starting centre
      setGeocoding(true);
      let centre = saved ?? { lat: DEFAULT_LAT, lng: DEFAULT_LNG };
      if (!saved) {
        const geo = await geocodeAddress();
        if (geo) centre = geo;
      }
      setGeocoding(false);

      const map = L.map(mapRef.current, {
        center: [centre.lat, centre.lng],
        zoom: 15,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      // Place initial marker
      const icon = pinIcon(L);
      const marker = L.marker([centre.lat, centre.lng], { icon, draggable: true }).addTo(map);
      marker.bindPopup('Faites glisser pour ajuster').openPopup();
      markerRef.current = marker;
      setPending(centre);

      // Click on map moves marker
      map.on('click', (e: any) => {
        const { lat, lng } = e.latlng;
        marker.setLatLng([lat, lng]);
        setPending({ lat, lng });
      });

      // Drag end updates pending
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng();
        setPending({ lat, lng });
      });

      mapInst.current = map;
    })();

    return () => {
      if (mapInst.current) {
        mapInst.current.remove();
        mapInst.current = null;
        markerRef.current = null;
      }
    };
  }, [open]);

  async function confirm() {
    if (!pending) return;
    setSaved(pending);
    setOpen(false);
    const { address: resolvedAddress, city: resolvedCity } = await reverseGeocode(pending.lat, pending.lng);
    onConfirm(pending.lat, pending.lng, resolvedAddress, resolvedCity);
  }

  return (
    <div className="sm:col-span-2">
      <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5">
        <MapPin className="w-3.5 h-3.5" />Localisation sur la carte
      </p>

      {/* Saved badge + open button */}
      <div className="flex items-center gap-3 mb-2">
        {saved ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-medium border border-green-200">
            <Check className="w-3 h-3" />
            Position enregistrée ({saved.lat.toFixed(5)}, {saved.lng.toFixed(5)})
          </span>
        ) : (
          <span className="text-xs text-muted-foreground italic">Aucune position enregistrée — l'adresse sera utilisée</span>
        )}
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-medium text-foreground hover:bg-muted transition-colors focus:outline-none"
        >
          <MapPin className="w-3.5 h-3.5" />
          {open ? 'Fermer la carte' : saved ? 'Modifier la position' : 'Sélectionner sur la carte'}
        </button>
      </div>

      {/* Expandable map */}
      {open && (
        <div className="rounded-2xl overflow-hidden border border-border relative" style={{ height: 340 }}>
          {geocoding && (
            <div className="absolute inset-0 z-[1000] flex items-center justify-center bg-background/70">
              <Loader2 className="w-6 h-6 animate-spin text-accent" />
            </div>
          )}
          <div ref={mapRef} className="w-full h-full" />

          {/* Floating action bar */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2">
            <div className="bg-white/90 backdrop-blur-sm rounded-xl px-3 py-1.5 text-xs text-muted-foreground shadow border border-border">
              Cliquez sur la carte ou déplacez le marqueur
            </div>
            <button
              type="button"
              onClick={confirm}
              disabled={!pending}
              className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-xl text-sm font-medium shadow hover:bg-accent/90 disabled:opacity-40 focus:outline-none transition-colors"
            >
              <Check className="w-3.5 h-3.5" />Confirmer
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-white/90 border border-border shadow text-muted-foreground hover:bg-muted focus:outline-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
