import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Dealer } from '@workspace/api-client-react';
import { MapPin, ShieldCheck, Car, CalendarCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import BookingModal from '@/components/BookingModal';

interface DealerCardProps {
  dealer: Dealer & { listingsCount?: number };
}

export default function DealerCard({ dealer }: DealerCardProps) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [showBooking, setShowBooking] = useState(false);

  const logoUrl = dealer.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(dealer.name)}&background=064E3B&color=fff&size=200`;
  const coverUrl = dealer.coverUrl || 'https://placehold.co/800x400/064E3B/111111?text=+';

  const handleBooking = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) { setLocation('/login'); return; }
    setShowBooking(true);
  };

  return (
    <>
      <Link href={`/dealers/${dealer.id}`}>
        <div className="group bg-card rounded-xl border border-border overflow-hidden hover:shadow-lg transition-all duration-300 hover:border-accent/50 cursor-pointer h-full flex flex-col relative">
          <div className="h-24 bg-muted relative overflow-hidden">
            <img src={coverUrl} alt="Cover" className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500" />
          </div>

          <div className="p-5 pt-0 flex flex-col flex-grow relative">
            <div className="w-16 h-16 rounded-lg border-4 border-card bg-background overflow-hidden -mt-8 mb-3 z-10 shadow-sm shrink-0">
              <img src={logoUrl} alt={dealer.name} className="w-full h-full object-cover" />
            </div>

            <h3 className="font-bold text-foreground text-lg mb-1 flex items-center gap-1.5">
              {dealer.name}
              {dealer.status === 'approved' && <ShieldCheck className="w-4 h-4 text-primary shrink-0" />}
            </h3>

            <div className="space-y-2 mt-2 flex-grow">
              {dealer.city && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <MapPin className="w-4 h-4" />
                  <span>{dealer.city}</span>
                </div>
              )}
              {dealer.listingsCount !== undefined && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Car className="w-4 h-4" />
                  <span>{dealer.listingsCount} véhicules en stock</span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-4 border-t flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-primary group-hover:text-accent transition-colors flex items-center gap-1">
                Voir la vitrine
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </span>
              <button
                type="button"
                onClick={handleBooking}
                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-accent/10 text-accent hover:bg-accent hover:text-accent-foreground transition-colors focus:outline-none flex-shrink-0"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                Rendez-vous
              </button>
            </div>
          </div>
        </div>
      </Link>

      {showBooking && (
        <BookingModal
          dealerId={dealer.id}
          title={dealer.name}
          onClose={() => setShowBooking(false)}
        />
      )}
    </>
  );
}
