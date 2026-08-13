import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

const STORAGE_KEY = 'automoto_cookie_consent';

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      // private mode / storage blocked — show anyway
      setVisible(true);
    }
  }, []);

  const accept = () => {
    try { localStorage.setItem(STORAGE_KEY, 'accepted'); } catch { /* noop */ }
    setVisible(false);
  };

  const refuse = () => {
    try { localStorage.setItem(STORAGE_KEY, 'refused'); } catch { /* noop */ }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Politique de cookies"
      className="fixed bottom-0 left-0 right-0 z-[200] p-4 sm:p-5 bg-card border-t border-border shadow-2xl"
    >
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground mb-0.5">🍪 Cookies &amp; confidentialité</p>
          <p className="text-xs text-muted-foreground leading-snug">
            Nous utilisons des cookies pour améliorer votre expérience, mesurer l&apos;audience et sécuriser nos services.{' '}
            <a href="/politique-de-confidentialite" className="underline hover:text-foreground transition-colors" target="_blank" rel="noopener noreferrer">
              En savoir plus
            </a>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={refuse}
            className="flex-1 sm:flex-none px-4 py-2 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            Refuser
          </button>
          <button
            type="button"
            onClick={accept}
            className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            Accepter
          </button>
          <button
            type="button"
            onClick={accept}
            aria-label="Fermer"
            className="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
