import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Menu, X, User, LogOut } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [, setLocation] = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setLocation('/');
  };

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-1 font-bold text-xl tracking-tight">
            <span className="text-primary">Auto</span>
            <span className="text-accent">Moto</span>
          </Link>
          <div className="hidden md:flex items-center gap-4 text-sm font-medium text-muted-foreground">
            <Link href="/listings" className="hover:text-foreground transition-colors">Annonces</Link>
            <Link href="/dealers" className="hover:text-foreground transition-colors">Concessionnaires</Link>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-4">
          <Button asChild variant="default" className="bg-accent text-accent-foreground hover:bg-accent/90">
            <Link href="/sell">Déposer une annonce</Link>
          </Button>

          {isAuthenticated ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full">
                  <User className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setLocation('/profile')}>Mon Profil</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLocation('/my-listings')}>Mes Annonces</DropdownMenuItem>
                {user?.role === 'dealer' && (
                  <DropdownMenuItem onClick={() => setLocation('/dealer/dashboard')}>Tableau de bord pro</DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                  <LogOut className="mr-2 h-4 w-4" />
                  Déconnexion
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button asChild variant="outline">
              <Link href="/login">Connexion</Link>
            </Button>
          )}
        </div>

        <button 
          className="md:hidden p-2 text-foreground"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        >
          {isMobileMenuOpen ? <X /> : <Menu />}
        </button>
      </div>

      {/* Mobile Menu */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t bg-background p-4 flex flex-col gap-4">
          <Link href="/listings" className="text-foreground font-medium" onClick={() => setIsMobileMenuOpen(false)}>Annonces</Link>
          <Link href="/dealers" className="text-foreground font-medium" onClick={() => setIsMobileMenuOpen(false)}>Concessionnaires</Link>
          
          <div className="h-px bg-border my-2" />
          
          {isAuthenticated ? (
            <>
              <Link href="/profile" className="text-foreground" onClick={() => setIsMobileMenuOpen(false)}>Mon Profil</Link>
              <Link href="/my-listings" className="text-foreground" onClick={() => setIsMobileMenuOpen(false)}>Mes Annonces</Link>
              {user?.role === 'dealer' && (
                <Link href="/dealer/dashboard" className="text-foreground" onClick={() => setIsMobileMenuOpen(false)}>Tableau de bord pro</Link>
              )}
              <button onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }} className="text-left text-destructive font-medium">Déconnexion</button>
            </>
          ) : (
            <Link href="/login" className="text-foreground font-medium" onClick={() => setIsMobileMenuOpen(false)}>Connexion</Link>
          )}
          
          <Button asChild className="w-full mt-4 bg-accent text-accent-foreground hover:bg-accent/90" onClick={() => setIsMobileMenuOpen(false)}>
            <Link href="/sell">Déposer une annonce</Link>
          </Button>
        </div>
      )}
    </nav>
  );
}
