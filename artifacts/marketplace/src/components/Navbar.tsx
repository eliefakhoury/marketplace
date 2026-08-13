import React, { useState, useCallback } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useGetConversations, useGetNotifications, useMarkAllNotificationsRead, getGetNotificationsQueryKey, useGetMyDealer, useAdminGetStats } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Menu, X, User, LogOut, LayoutDashboard, MessageCircle, Shield, Bell, CheckCircle, XCircle, Briefcase, Zap, Settings } from 'lucide-react';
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
  const queryClient = useQueryClient();
  const { data: notifications = [] } = useGetNotifications({
    query: { enabled: isAuthenticated, refetchInterval: 30000 } as any,
  });
  const { mutate: markAllRead } = useMarkAllNotificationsRead();
  const { data: myDealer } = useGetMyDealer({ query: { enabled: isAuthenticated } as any });
  const isDealer = !!(myDealer as any)?.id;
  const { data: adminStats } = useAdminGetStats({ query: { enabled: user?.role === 'admin', refetchInterval: 60000 } as any });
  const adminPendingCount: number = (adminStats as any)?.pendingListings ?? 0;
  const unreadCount = (conversations as any[]).reduce((sum: number, c: any) => sum + (c.unreadCount ?? 0), 0);
  const unreadNotifCount = (notifications as any[]).filter((n: any) => !n.read).length;

  const handleBellOpen = useCallback((open: boolean) => {
    if (open && unreadNotifCount > 0) {
      // Optimistically mark all as read in the cache immediately
      const key = getGetNotificationsQueryKey();
      queryClient.setQueryData(key, (old: any[] = []) =>
        old.map((n) => ({ ...n, read: true })),
      );
      // Then persist to server
      markAllRead({}, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
      });
    }
  }, [unreadNotifCount, markAllRead, queryClient]);

  const close = () => setMobileOpen(false);

  const handleLogout = () => {
    logout();
    close();
    window.location.href = '/';
  };

  // Avatar initials from name or last 2 digits of phone
  const initials = user?.name
    ? user.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    : user?.phone?.slice(-2) ?? '?';

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="w-full px-4 h-16 flex items-center">

        {/* Logo — left */}
        <div className="flex-1">
          <Link href="/" className="flex items-center gap-0.5 font-bold text-xl tracking-tight">
            <span className="text-primary">Auto</span>
            <span className="text-accent">Moto</span>
          </Link>
        </div>

        {/* Nav links — center */}
        <div className="hidden md:flex items-center gap-4 text-sm font-medium text-muted-foreground">
          <Link href="/listings" className="hover:text-foreground transition-colors">
            Annonces
          </Link>
          <Link href="/dealers" className="hover:text-foreground transition-colors">
            Concessionnaires
          </Link>
          <Link href="/encheres" className="hover:text-foreground transition-colors">
            Enchères
          </Link>
        </div>

        {/* Desktop right side */}
        <div className="flex-1 hidden md:flex items-center gap-3 justify-end">
          <Button variant="default" className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent" onClick={() => setLocation('/sell')}>
            Déposer une annonce
          </Button>

          {isAuthenticated && (
            <DropdownMenu onOpenChange={handleBellOpen}>
              <DropdownMenuTrigger asChild>
                <button
                  className="relative p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-muted"
                >
                  <Bell className="w-5 h-5" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center leading-none">
                      {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 p-0">
                <div className="px-4 py-3 border-b flex items-center justify-between">
                  <p className="text-sm font-semibold">Notifications</p>
                  {(notifications as any[]).length > 0 && (
                    <span className="text-xs text-muted-foreground">{(notifications as any[]).length} récentes</span>
                  )}
                </div>
                {(notifications as any[]).length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                    <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    Aucune notification pour l'instant.
                  </div>
                ) : (
                  <>
                    {(notifications as any[]).slice(0, 6).map((notif: any) => {
                      const IconMap: Record<string, React.ElementType> = {
                        message: MessageCircle,
                        listing_approved: CheckCircle,
                        listing_rejected: XCircle,
                        offer_received: Briefcase,
                        boost_activated: Zap,
                      };
                      const Icon = IconMap[notif.type] ?? Bell;
                      // Strip leading emoji character from stored titles
                      const title = notif.title.replace(/^[\p{Emoji}\s]+/u, '').trim();
                      return (
                        <div
                          key={notif.id}
                          onClick={() => { if (notif.url) setLocation(notif.url); }}
                          className={`px-4 py-3 flex items-start gap-3 cursor-default ${!notif.read ? 'bg-gray-50' : ''}`}
                        >
                          <Icon className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm leading-snug ${!notif.read ? 'font-semibold' : 'font-medium'}`}>{title}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{notif.body}</p>
                          </div>
                          {!notif.read && <span className="w-2 h-2 rounded-full bg-destructive flex-shrink-0 mt-1" />}
                        </div>
                      );
                    })}
                    {(notifications as any[]).length > 6 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setLocation('/account')} className="px-4 py-2.5 text-sm text-primary font-medium justify-center">
                          Voir tout →
                        </DropdownMenuItem>
                      </>
                    )}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Task: messaging-voip — visible messages icon with unread badge on desktop nav */}
          {isAuthenticated && (
            <Link href="/messages">
              <button
                className="relative p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-muted"
                title="Messages"
              >
                <MessageCircle className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center leading-none">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            </Link>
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
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuItem onClick={() => setLocation('/account')} className="focus:bg-gray-100">
                  <User className="mr-2 h-4 w-4" />
                  Mon compte
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLocation('/messages')} className="focus:bg-gray-100">
                  <MessageCircle className="mr-2 h-4 w-4" />
                  <span className="flex-1">Messages</span>
                  {unreadCount > 0 && (
                    <span className="ml-2 min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center px-1">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLocation('/account?tab=parametres')} className="focus:bg-gray-100">
                  <Settings className="mr-2 h-4 w-4" />
                  Paramètres
                </DropdownMenuItem>
                {(isDealer || user?.role === 'admin') && (
                  <DropdownMenuItem onClick={() => setLocation('/dealer/dashboard')} className="focus:bg-gray-100">
                    <LayoutDashboard className="mr-2 h-4 w-4" />
                    Espace pro
                  </DropdownMenuItem>
                )}
                {user?.role === 'admin' && (
                  <DropdownMenuItem onClick={() => setLocation('/admin')} className="focus:bg-gray-100">
                    <Shield className="mr-2 h-4 w-4" />
                    Modération
                    {adminPendingCount > 0 && (
                      <span className="ml-auto text-[10px] font-bold bg-amber-500 text-white rounded-full px-1.5 py-0.5 leading-none">{adminPendingCount}</span>
                    )}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-destructive focus:bg-gray-100 focus:text-destructive"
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
          <Link href="/encheres" className="text-foreground font-medium py-2.5 min-h-[44px] flex items-center" onClick={close}>
            Enchères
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
              <Link href="/account?tab=parametres" className="text-foreground py-1" onClick={close}>
                Paramètres
              </Link>
              {(isDealer || user?.role === 'admin') && (
                <Link href="/dealer/dashboard" className="text-foreground py-1" onClick={close}>
                  Espace pro
                </Link>
              )}
              {user?.role === 'admin' && (
                <Link href="/admin" className="text-foreground py-1" onClick={close}>
                  Modération
                </Link>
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
            className="w-full mt-2 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent"
            onClick={() => { close(); setLocation('/sell'); }}
          >
            Déposer une annonce
          </Button>
        </div>
      )}
    </nav>
  );
}
