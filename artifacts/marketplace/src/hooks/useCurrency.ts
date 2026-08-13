import { useState, useCallback, useEffect } from 'react';

export type Currency = 'XOF' | 'EUR' | 'USD';

// XOF per unit (1 EUR = 655.957 XOF, 1 USD ≈ 600 XOF)
const RATES: Record<Currency, number> = {
  XOF: 1,
  EUR: 655.957,
  USD: 600,
};

// ── Singleton store (no React Context needed) ────────────────────────────────
function getStoredCurrency(): Currency {
  try {
    const stored = localStorage.getItem('preferred-currency');
    if (stored === 'XOF' || stored === 'EUR' || stored === 'USD') return stored as Currency;
  } catch {
    // ignore SSR / private browsing
  }
  return 'XOF';
}

let _currency: Currency = getStoredCurrency();
const _listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  _listeners.add(fn);
  return () => { _listeners.delete(fn); };
}

function getSnapshot(): Currency {
  return _currency;
}

function setCurrencyGlobal(c: Currency) {
  _currency = c;
  try { localStorage.setItem('preferred-currency', c); } catch { /* ignore */ }
  _listeners.forEach((fn) => fn());
}

// ── Hook ─────────────────────────────────────────────────────────────────────
export function useCurrency(): {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  formatPrice: (xofAmount: number) => string;
} {
  const [currency, setCurrencyState] = useState<Currency>(getSnapshot);

  useEffect(() => {
    // Sync if currency changed before this component mounted
    setCurrencyState(getSnapshot());
    return subscribe(() => setCurrencyState(getSnapshot()));
  }, []);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyGlobal(c);
  }, []);

  const formatPrice = useCallback(
    (xof: number): string => {
      if (currency === 'XOF') return xof.toLocaleString('fr-FR') + ' FCFA';
      if (currency === 'EUR') return '€' + Math.round(xof / RATES.EUR).toLocaleString('fr-FR');
      if (currency === 'USD') return '$' + Math.round(xof / RATES.USD).toLocaleString('fr-FR');
      return xof.toLocaleString('fr-FR') + ' FCFA';
    },
    [currency],
  );

  return { currency, setCurrency, formatPrice };
}
