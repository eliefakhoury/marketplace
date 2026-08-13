import { createContext, useContext, useEffect, useState, ReactNode, createElement } from 'react';

const MAX_ITEMS = 3;
const STORAGE_KEY = 'comparison_ids';

interface ComparisonContextValue {
  ids: number[];
  addToComparison: (id: number) => void;
  removeFromComparison: (id: number) => void;
  clearComparison: () => void;
  isInComparison: (id: number) => boolean;
}

const ComparisonContext = createContext<ComparisonContextValue | null>(null);

function loadIds(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'number');
    return [];
  } catch {
    return [];
  }
}

export function ComparisonProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<number[]>(loadIds);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  }, [ids]);

  const addToComparison = (id: number) => {
    setIds((prev) => {
      if (prev.includes(id)) return prev;
      if (prev.length >= MAX_ITEMS) return prev;
      return [...prev, id];
    });
  };

  const removeFromComparison = (id: number) => {
    setIds((prev) => prev.filter((x) => x !== id));
  };

  const clearComparison = () => {
    setIds([]);
  };

  const isInComparison = (id: number) => ids.includes(id);

  return createElement(
    ComparisonContext.Provider,
    { value: { ids, addToComparison, removeFromComparison, clearComparison, isInComparison } },
    children,
  );
}

export function useComparison(): ComparisonContextValue {
  const ctx = useContext(ComparisonContext);
  if (!ctx) throw new Error('useComparison must be used inside ComparisonProvider');
  return ctx;
}
