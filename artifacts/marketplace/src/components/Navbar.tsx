import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useGetConversations } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Menu, X, User, LogOut, LayoutDashboard, MessageCircle, Shield, Bell } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [, setLocation] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: conversations = [] } = useGetConversations({
    query: { enabled: isAuthenticated, refetchInterval: 30000 } as any,
  });
  const unreadCount = (conversations as any[]).reduce((sum: number, c: any) => sum + (c.unreadCount ?? 0), 0);

  const close = () => setMobileOpen(false);

  const handleLogout = () => {
    logout();
    setLocation('/');
    close();
  };

  // Avatar initials from name or last 2 digits of phone
  const initials = user?.name
    ? user.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    : user?.phone?.slice(-2) ?? '?';

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">

        {/* Logo + nav links */}
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-0.5 font-bold text-xl tracking-tight">
            <span className="text-primary">Auto</span>
            <span className="text-accent">Moto</span>
          </Link>
          <div className="hidden md:flex items-center gap-4 text-sm font-medium text-muted-foreground">
            <Link href="/listings" className="hover:text-foreground transition-colors">
              Annonces
            </Link>
            <Link href="/dealers" className="hover:text-foreground transition-colors">
              Concessionnaires
            </Link>
          </div>
        </div>

        {/* Desktop right side */}
        <div className="hidden md:flex items-center gap-3">
          <Button variant="default" className="bg-accent text-accent-foreground hover:bg-accent/90" onClick={() => setLocation('/sell')}>
            Déposer une annonce
          </Button>

          {isAuthenticated && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="relative p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-muted">
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center leading-none">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 p-0">
                <div className="px-4 py-3 border-b">
                  <p className="text-sm font-semibold">Notifications</p>
                </div>
                {(conversations as any[]).length === 0 ? (
                  <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                    Aucune notification pour l'instant.
                  </div>
                ) : (
                  <>
                    {(conversations as any[]).slice(0, 5).map((conv: any) => {
                      const name = conv.otherUser?.name ?? 'Acheteur';
                      const initials = name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
                      const hasUnread = conv.unreadCount > 0;
                      return (
                        <DropdownMenuItem key={conv.id} onClick={() => setLocation('/messages')} className="px-4 py-3 gap-3 cursor-pointer">
                          <div className={`w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold ${hasUnread ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                            {conv.otherUser?.avatarUrl
                              ? <img src={conv.otherUser.avatarUrl} alt="" className="w-full h-full object-cover rounded-full" />
                              : initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm truncate ${hasUnread ? 'font-semibold' : 'font-medium'}`}>{name}</p>
                            <p className="text-xs text-muted-foreground truncate">{conv.lastMessage?.body ?? 'Démarrez la conversation…'}</p>
                          </div>
                          {hasUnread && (
                            <span className="w-2 h-2 rounded-full bg-destructive flex-shrink-0" />
                          )}
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setLocation('/account')} className="px-4 py-2.5 text-sm text-primary font-medium justify-center">
                      Voir tous les messages →
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {isAuthenticated ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="w-10 h-10 rounded-full bg-primary overflow-hidden flex items-center justify-center text-primary-foreground text-sm font-bold hover:opacity-90 transition-opacity">
                  {user?.avatarUrl
                    ? <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                    : initials
                  }
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-3 py-2">
                  <p className="text-sm font-medium truncate">{user?.name || 'Mon compte'}</p>
                  <p className="text-xs text-muted-foreground truncate">{user?.phone}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setLocation('/account')}>
                  <User className="mr-2 h-4 w-4" />
                  Mon compte
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLocation('/messages')}>
                  <MessageCircle className="mr-2 h-4 w-4" />
                  <span className="flex-1">Messages</span>
                  {unreadCount > 0 && (
                    <span className="ml-2 min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center px-1">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </DropdownMenuItem>
                {user?.role === 'admin' && (
                  <>
                    <DropdownMenuItem onClick={() => setLocation('/dealer/dashboard')}>
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      Espace pro
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLocation('/admin')}>
                      <Shield className="mr-2 h-4 w-4" />
                      Modération
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-destructive focus:text-destructive"
                >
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

        {/* Mobile hamburger */}
        <button
          className="md:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-foreground"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Menu"
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t bg-background p-4 flex flex-col gap-3">
          <Link href="/listings" className="text-foreground font-medium py-2.5 min-h-[44px] flex items-center" onClick={close}>
            Annonces
          </Link>
          <Link href="/dealers" className="text-foreground font-medium py-2.5 min-h-[44px] flex items-center" onClick={close}>
            Concessionnaires
          </Link>

          <div className="h-px bg-border my-1" />

          {isAuthenticated ? (
            <>
              <Link href="/account" className="text-foreground py-1" onClick={close}>
                Mon compte
              </Link>
              <Link href="/messages" className="text-foreground py-1 flex items-center justify-between" onClick={close}>
                <span>Messages</span>
                {unreadCount > 0 && (
                  <span className="min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center px-1">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>
              {user?.role === 'admin' && (
                <>
                  <Link href="/dealer/dashboard" className="text-foreground py-1" onClick={close}>
                    Espace pro
                  </Link>
                  <Link href="/admin" className="text-foreground py-1" onClick={close}>
                    Modération
                  </Link>
                </>
              )}
              <button
                onClick={handleLogout}
                className="text-left text-destructive font-medium py-1"
              >
                Déconnexion
              </button>
            </>
          ) : (
            <Link href="/login" className="text-foreground font-medium py-1" onClick={close}>
              Connexion
            </Link>
          )}

          <Button
            className="w-full mt-2 bg-accent text-accent-foreground hover:bg-accent/90"
            onClick={() => { close(); setLocation('/sell'); }}
          >
            Déposer une annonce
          </Button>
        </div>
      )}
    </nav>
  );
}
