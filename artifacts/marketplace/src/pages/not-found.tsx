import { useLocation } from "wouter";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  const [, setLocation] = useLocation();
  return (
    <div className="flex min-h-[calc(100vh-16rem)] w-full items-center justify-center p-4">
      <div className="text-center bg-card p-8 rounded-2xl border shadow-sm max-w-md w-full">
        <AlertCircle className="w-16 h-16 text-destructive mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Page introuvable</h1>
        <p className="text-muted-foreground mb-6">
          La page que vous recherchez n'existe pas ou a été déplacée.
        </p>
        <button 
          onClick={() => setLocation("/")}
          className="bg-primary text-primary-foreground px-6 py-2 rounded-lg font-medium hover:bg-primary/90 transition-colors"
        >
          Retour à l'accueil
        </button>
      </div>
    </div>
  );
}
