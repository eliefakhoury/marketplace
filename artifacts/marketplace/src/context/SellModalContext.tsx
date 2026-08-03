import React, { createContext, useContext, useState } from 'react';

interface SellModalContextValue {
  open: boolean;
  openSellModal: () => void;
  closeSellModal: () => void;
}

const SellModalContext = createContext<SellModalContextValue>({
  open: false,
  openSellModal: () => {},
  closeSellModal: () => {},
});

export function SellModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <SellModalContext.Provider value={{
      open,
      openSellModal: () => setOpen(true),
      closeSellModal: () => setOpen(false),
    }}>
      {children}
    </SellModalContext.Provider>
  );
}

export function useSellModal() {
  return useContext(SellModalContext);
}
