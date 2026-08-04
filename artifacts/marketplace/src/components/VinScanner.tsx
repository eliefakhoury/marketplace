import React, { useState, useRef, useEffect, useCallback } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, ScanLine, AlertCircle, CheckCircle2, Keyboard, RefreshCw } from 'lucide-react';

export interface VinDecodedData {
  vin: string;
  make: string | null;
  model: string | null;
  year: string | null;
  vehicleType: string;
  fuelType: string | null;
  engineSize: string | null;
  isEv: boolean;
  trim: string | null;
  bodyClass: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDecoded: (data: VinDecodedData) => void;
}

// VIN: 17 uppercase alphanumeric, no I/O/Q
const VIN_RE = /[A-HJ-NPR-Z0-9]{17}/i;

export default function VinScanner({ open, onOpenChange, onDecoded }: Props) {
  const videoRef  = useRef<HTMLVideoElement>(null);
  const stopRef   = useRef<(() => void) | null>(null);
  const scannedRef = useRef(false);

  const [mode,      setMode]      = useState<'scan' | 'manual'>('scan');
  const [manual,    setManual]    = useState('');
  const [loading,   setLoading]   = useState(false);
  const [camErr,    setCamErr]    = useState<string | null>(null);
  const [apiErr,    setApiErr]    = useState<string | null>(null);
  const [decoded,   setDecoded]   = useState<VinDecodedData | null>(null);

  /* ── API call ─────────────────────────────────────────── */
  const decodeVin = useCallback(async (vin: string) => {
    setLoading(true);
    setApiErr(null);
    try {
      const res  = await fetch(`/api/vin/${vin.toUpperCase()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur inconnue');
      setDecoded(data as VinDecodedData);
      stopRef.current?.();
    } catch (e: any) {
      setApiErr(e.message);
      scannedRef.current = false; // allow re-scan
    } finally {
      setLoading(false);
    }
  }, []);

  /* ── Camera ───────────────────────────────────────────── */
  const startCamera = useCallback(async () => {
    if (!videoRef.current) { setCamErr('[Debug] video element not yet mounted'); return; }
    scannedRef.current = false;
    setCamErr(null);

    const isMobile = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    const onResult = (result: any) => {
      if (result && !scannedRef.current) {
        const match = result.getText().match(VIN_RE);
        if (match) { scannedRef.current = true; decodeVin(match[0]); }
      }
    };

    try {
      // Call getUserMedia directly — this is what triggers the browser permission prompt.
      // facingMode 'ideal' means "prefer this, but don't hard-fail if unavailable".
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: isMobile ? 'environment' : 'user' },
          width:  { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      // Support all barcode types a VIN might appear in:
      //   Code39 / Code128 — VIN sticker on the vehicle (door jamb, dashboard)
      //   PDF417           — French carte grise (certificat d'immatriculation)
      //   QR / DataMatrix  — some modern vehicle documents
      // TRY_HARDER improves detection on flat documents held up to a laptop camera.
      const hints = new Map<DecodeHintType, any>();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.CODE_39,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_93,
        BarcodeFormat.PDF_417,
        BarcodeFormat.QR_CODE,
        BarcodeFormat.DATA_MATRIX,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);

      // 150 ms between attempts — snappier than the 500 ms default.
      const reader   = new BrowserMultiFormatReader(hints, 150);
      const controls = await reader.decodeFromStream(stream, videoRef.current!, onResult);
      stopRef.current = () => {
        controls.stop();
        stream.getTracks().forEach(t => t.stop());
      };
    } catch (e: any) {
      // Show the real browser error (e.g. NotAllowedError, NotFoundError, NotReadableError)
      // so we know exactly what went wrong.
      const name = e?.name ? `[${e.name}] ` : '';
      setCamErr(`${name}${e?.message ?? "Impossible d'accéder à la caméra"}`);
    }
  }, [decodeVin]);

  /* Start / stop camera when dialog opens/closes or mode changes.
     Use a short delay so the Radix Dialog finishes its entry animation
     and React has committed the <video> node before we try to attach a stream. */
  useEffect(() => {
    if (!open || mode !== 'scan' || decoded) return;
    const tid = setTimeout(startCamera, 250);
    return () => {
      clearTimeout(tid);
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [open, mode, decoded, startCamera]);

  /* ── Handlers ─────────────────────────────────────────── */
  const handleClose = () => {
    stopRef.current?.();
    stopRef.current = null;
    setDecoded(null); setApiErr(null); setCamErr(null);
    setManual(''); setMode('scan'); scannedRef.current = false;
    onOpenChange(false);
  };

  const handleApply = () => { if (decoded) { onDecoded(decoded); handleClose(); } };

  const handleManual = (e: React.FormEvent) => {
    e.preventDefault();
    const v = manual.trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) {
      setApiErr('VIN invalide — 17 caractères alphanumériques requis (pas de I, O ou Q)');
      return;
    }
    setApiErr(null);
    decodeVin(v);
  };

  const goScan   = () => { setMode('scan'); setDecoded(null); setApiErr(null); };
  const goManual = () => { stopRef.current?.(); stopRef.current = null; setMode('manual'); setApiErr(null); };

  const fuelLabel = (data: VinDecodedData) => {
    if (data.isEv) return 'Électrique';
    const map: Record<string, string> = { essence: 'Essence', diesel: 'Diesel', hybride: 'Hybride', gpl: 'GPL', autre: 'Autre' };
    return data.fuelType ? (map[data.fuelType] ?? data.fuelType) : '—';
  };

  /* ── Render ───────────────────────────────────────────── */
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-sm p-0 overflow-hidden gap-0">
        <DialogHeader className="px-5 pt-5 pb-4 border-b border-gray-100">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-accent" />
            Scanner le numéro VIN
          </DialogTitle>
        </DialogHeader>

        {/* ── SUCCESS ───────────────────────────────────── */}
        {decoded ? (
          <div className="px-5 py-5 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-green-50 rounded-xl border border-green-200">
              <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-green-800">VIN décodé</p>
                <p className="text-xs text-green-700 font-mono mt-0.5 break-all">{decoded.vin}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {decoded.make       && <InfoRow label="Marque"     value={decoded.make} />}
              {decoded.model      && <InfoRow label="Modèle"     value={decoded.model} />}
              {decoded.year       && <InfoRow label="Année"      value={decoded.year} />}
              {decoded.trim       && <InfoRow label="Finition"   value={decoded.trim} />}
              <InfoRow label="Carburant" value={fuelLabel(decoded)} />
              {decoded.engineSize && <InfoRow label="Cylindrée"  value={`${decoded.engineSize} cc`} />}
            </div>
            <div className="flex gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" className="flex-1 gap-1.5" onClick={goScan}>
                <RefreshCw className="w-3.5 h-3.5" /> Rescanner
              </Button>
              <Button type="button" size="sm" className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90" onClick={handleApply}>
                Remplir le formulaire
              </Button>
            </div>
          </div>

        /* ── CAMERA ───────────────────────────────────── */
        ) : mode === 'scan' ? (
          <div>
            <div className="relative bg-black" style={{ aspectRatio: '4/3' }}>
              <video ref={videoRef} className="w-full h-full object-cover" muted autoPlay playsInline />

              {!camErr && (
                <div className="absolute inset-0 pointer-events-none">
                  {/* vignette */}
                  <div className="absolute inset-0 bg-black/45" />
                  {/* scan window — cleared via mix-blend-mode trick */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="relative w-[88%]" style={{ height: 72 }}>
                      {/* transparent cutout */}
                      <div className="absolute inset-0 rounded" style={{ backgroundColor: 'transparent', boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)' }} />
                      {/* corner marks */}
                      <CornerMark pos="tl" /><CornerMark pos="tr" />
                      <CornerMark pos="bl" /><CornerMark pos="br" />
                      {/* animated scan line */}
                      {loading
                        ? <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-6 h-6 text-white animate-spin" /></div>
                        : <div className="absolute inset-x-1 top-1/2 h-0.5 bg-accent opacity-80 animate-vin-scan" />
                      }
                    </div>
                  </div>
                </div>
              )}

              {camErr && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white text-center px-6">
                  <AlertCircle className="w-8 h-8 text-red-400" />
                  <p className="text-sm leading-relaxed">Accès caméra refusé.<br />Autorisez la caméra dans les réglages de votre navigateur.</p>
                </div>
              )}
            </div>

            <div className="px-5 py-4 space-y-3">
              <p className="text-xs text-muted-foreground text-center leading-relaxed">
                Pointez la caméra vers le code-barres VIN<br className="hidden sm:block" /> (pare-brise côté conducteur, ou plaque de châssis)
              </p>
              {apiErr && (
                <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{apiErr}</span>
                </div>
              )}
              <button type="button" onClick={goManual} className="flex items-center gap-1.5 text-sm text-accent mx-auto hover:underline">
                <Keyboard className="w-3.5 h-3.5" /> Saisir le VIN manuellement
              </button>
            </div>
          </div>

        /* ── MANUAL ───────────────────────────────────── */
        ) : (
          <form onSubmit={handleManual} className="px-5 py-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Numéro VIN</label>
              <Input
                value={manual}
                onChange={e => setManual(e.target.value.toUpperCase())}
                placeholder="Ex : WBA3A5C50CF256034"
                maxLength={17}
                autoFocus
                className="font-mono tracking-widest"
              />
              <p className="text-xs text-muted-foreground">
                17 caractères — visible sur le pare-brise ou la carte grise
              </p>
            </div>
            {apiErr && (
              <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{apiErr}</span>
              </div>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="flex-1 gap-1.5" onClick={goScan}>
                <ScanLine className="w-3.5 h-3.5" /> Scanner
              </Button>
              <Button
                type="submit" size="sm"
                className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90"
                disabled={loading || manual.length < 17}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Décoder'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CornerMark({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  const base = 'absolute w-4 h-4 border-white border-2';
  const styles: Record<string, string> = {
    tl: 'top-0 left-0 border-r-0 border-b-0 rounded-tl',
    tr: 'top-0 right-0 border-l-0 border-b-0 rounded-tr',
    bl: 'bottom-0 left-0 border-r-0 border-t-0 rounded-bl',
    br: 'bottom-0 right-0 border-l-0 border-t-0 rounded-br',
  };
  return <span className={`${base} ${styles[pos]}`} />;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-50 rounded-lg px-3 py-2">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wide leading-tight">{label}</p>
      <p className="text-sm font-medium text-foreground truncate">{value}</p>
    </div>
  );
}
