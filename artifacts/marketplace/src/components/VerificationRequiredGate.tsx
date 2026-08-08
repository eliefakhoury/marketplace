import React from 'react';
import { useLocation } from 'wouter';

interface Props {
  onBack?: () => void;
}

export default function VerificationRequiredGate({ onBack }: Props) {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-border p-10 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
          <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
          </svg>
        </div>
        <div>
          <h2 className="text-xl font-bold text-gray-900">Vérification d'identité requise</h2>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
            Pour contacter un vendeur, vous devez d'abord vérifier votre identité. Cela garantit la sécurité des transactions pour tous les utilisateurs.
          </p>
        </div>
        <div className="bg-gray-50 rounded-xl p-4 text-left space-y-2">
          <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Ce qu'il vous faut</p>
          {["Un selfie en temps réel", "Votre carte nationale d'identité"].map(item => (
            <div key={item} className="flex items-center gap-2 text-sm text-gray-600">
              <svg className="w-4 h-4 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
              </svg>
              {item}
            </div>
          ))}
        </div>
        <div className="space-y-3 pt-1">
          <button
            onClick={() => setLocation('/account?tab=parametres')}
            className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-sm hover:bg-accent/90 transition-colors"
          >
            Vérifier mon identité
          </button>
          <button
            onClick={onBack ?? (() => window.history.back())}
            className="w-full py-2.5 rounded-xl border border-border text-sm text-muted-foreground hover:bg-gray-50 transition-colors"
          >
            Retour
          </button>
        </div>
      </div>
    </div>
  );
}
