import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { MapPin, Loader2 } from 'lucide-react';

// Default centre: Abidjan
const DEFAULT_LAT = 5.3599517;
const DEFAULT_LNG = -4.0082563;

interface DealerMapProps {
  lat: number;
  lng: number;
  /** Fallback address query when coordinates aren't available (unused in this component – kept for typing parity) */
  label?: string;
}

export default function DealerMap({ lat, lng, label }: DealerMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef       = useRef<any>(null);

  useEffect(() => {
    let L: any;

    (async () => {
      L = await import('leaflet');
      if (mapRef.current || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center:             [lat, lng],
        zoom:               15,
        zoomControl:        true,
        scrollWheelZoom:    true,
        dragging:           true,
        touchZoom:          true,
        doubleClickZoom:    true,
        boxZoom:            true,
        keyboard:           true,
        attributionControl: false,   // removes the © bar entirely
      });

      // Standard OSM tiles – full street detail, attribution control already off
      L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 19 }
      ).addTo(map);

      // Amber teardrop pin via DivIcon (no image-URL dependency)
      const icon = L.divIcon({
        html: `
          <div style="
            width:22px;height:22px;
            background:#f59e0b;
            border-radius:50% 50% 50% 0;
            transform:rotate(-45deg);
            border:3px solid #fff;
            box-shadow:0 2px 8px rgba(0,0,0,.35);
          "></div>`,
        className:   '',
        iconSize:    [22, 22],
        iconAnchor:  [11, 22],
      });

      L.marker([lat, lng], { icon }).addTo(map);
      mapRef.current = map;
    })();

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [lat, lng]);

  // z-0 + isolation:isolate creates a stacking context so Leaflet's internal
  // panes (z-index 200–700) can never paint above the sticky site menu.
  return <div ref={containerRef} className="absolute inset-0 w-full h-full z-0" style={{ isolation: 'isolate' }} />;
}

/** Geocodes an address string via OpenCage then renders DealerMap. */
export function DealerMapGeocoded({ address }: { address: string }) {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const key = import.meta.env.VITE_OPENCAGE_API_KEY as string | undefined;
    if (!key || !address) {
      setCoords({ lat: DEFAULT_LAT, lng: DEFAULT_LNG });
      setLoading(false);
      return;
    }
    fetch(`https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(address)}&key=${key}&limit=1`)
      .then(r => r.json())
      .then(j => {
        const g = j?.results?.[0]?.geometry;
        setCoords(g?.lat != null ? { lat: g.lat, lng: g.lng } : { lat: DEFAULT_LAT, lng: DEFAULT_LNG });
      })
      .catch(() => setCoords({ lat: DEFAULT_LAT, lng: DEFAULT_LNG }))
      .finally(() => setLoading(false));
  }, [address]);

  if (loading) return (
    <div className="absolute inset-0 flex items-center justify-center bg-muted/40">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );
  if (!coords) return null;
  return <DealerMap lat={coords.lat} lng={coords.lng} />;
}
