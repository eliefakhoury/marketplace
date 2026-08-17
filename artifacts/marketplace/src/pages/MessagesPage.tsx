import React, { useState, useEffect, useRef } from 'react';
import { useParams, useLocation } from 'wouter';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import {
  useGetConversations,
  useGetConversationMessages,
  useSendMessage,
  useMarkConversationRead,
  useBlockUser,
  useUnblockUser,
  useReportUser,
  customFetch,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { MessageCircle, ChevronLeft, Send, Loader2, Ban, Flag, AlertTriangle, Search, CheckCheck, Trash2, ImagePlus, X, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { proseProps, plainProps, capSentences } from '@/lib/textAssist';

export default function MessagesPage() {
  const { id } = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const activeId = id ? parseInt(id, 10) : null;

  const { data: conversations = [], isError: convError, refetch: refetchList } = useGetConversations({
    query: { refetchInterval: 10000 } as any,
  });

  const { data: messages = [], isLoading: isLoadingMessages, isError: msgError, refetch: refetchMessages } = useGetConversationMessages(
    activeId ?? 0,
    { query: { enabled: !!activeId, refetchInterval: 5000 } as any },
  );

  const sendMessage  = useSendMessage();
  const markRead     = useMarkConversationRead();
  const blockUser    = useBlockUser();
  const unblockUser  = useUnblockUser();
  const reportUser   = useReportUser();
  const deleteConversation = useMutation({
    mutationFn: (conversationId: number) => customFetch(`/api/conversations/${conversationId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['/api/conversations'] });
      setLocation('/messages');
      toast({ title: 'Conversation supprimée' });
    },
    onError: () => toast({ title: 'Erreur', description: 'Impossible de supprimer la conversation.', variant: 'destructive' }),
  });

  const [inputFocused, setInputFocused] = useState(false);
  const [draft, setDraft] = useState(() => {
    // Restore pre-filled greeting from ListingDetailPage contact CTA
    try {
      const convId = window.location.pathname.split('/').pop();
      const saved = convId ? sessionStorage.getItem(`draft_conv_${convId}`) : null;
      if (saved) { sessionStorage.removeItem(`draft_conv_${convId}`); return saved; }
    } catch {}
    return '';
  });
  const [convSearch, setConvSearch] = useState('');
  const [reportOpen, setReportOpen]   = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportMode, setReportMode] = useState<'report' | 'dispute'>('report');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [disputePending, setDisputePending] = useState(false);
  const [counterOfferMsgId, setCounterOfferMsgId] = useState<number | null>(null);
  const [counterPrice, setCounterPrice] = useState('');
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const bottomRef    = useRef<HTMLDivElement>(null);
  const messagesRef  = useRef<HTMLDivElement>(null);
  const inputRef     = useRef<HTMLTextAreaElement>(null);

  // Dealer conversations are hidden here only for the SELLER side (the dealer
  // portal has its own Conversations tab). Buyers must always see all of their
  // conversations, including those about dealer listings.
  const personalConvs = (conversations as any[]).filter(
    (c: any) => !(c.listing?.dealerId && c.sellerId === user?.id),
  );

  const activeConv = personalConvs.find((c: any) => c.id === activeId);

  // Auto-select most recent conversation when none is active
  useEffect(() => {
    if (!activeId && personalConvs.length > 0) {
      setLocation(`/messages/${personalConvs[0].id}`);
    }
  }, [activeId, personalConvs.length]);

  // Mark as read when opening a thread
  useEffect(() => {
    if (activeId) {
      markRead.mutate({ conversationId: activeId }, { onSuccess: () => refetchList() });
    }
  }, [activeId]);

  // Restore draft from localStorage when switching conversations
  useEffect(() => {
    if (!activeId) return;
    // Only restore if the current draft state is empty (don't override user typing)
    setDraft(prev => {
      if (prev !== '') return prev;
      try {
        return localStorage.getItem(`msg_draft_${activeId}`) ?? '';
      } catch {
        return '';
      }
    });
  }, [activeId]);

  // Persist draft to localStorage on change
  useEffect(() => {
    if (!activeId) return;
    try {
      if (draft) {
        localStorage.setItem(`msg_draft_${activeId}`, draft);
      } else {
        localStorage.removeItem(`msg_draft_${activeId}`);
      }
    } catch {}
  }, [draft, activeId]);

  // Scroll to bottom on new messages — scroll the inner container, not the page
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingImage(file);
    const url = URL.createObjectURL(file);
    setPendingImagePreview(url);
    // Reset the input so the same file can be re-selected
    e.target.value = '';
  };

  const clearPendingImage = () => {
    setPendingImage(null);
    if (pendingImagePreview) { URL.revokeObjectURL(pendingImagePreview); }
    setPendingImagePreview(null);
  };

  const handleSend = async () => {
    const text = draft.trim();
    if ((!text && !pendingImage) || !activeId || sendMessage.isPending || imageUploading) return;
    try {
      let imageUrl: string | undefined;
      if (pendingImage) {
        setImageUploading(true);
        try {
          const formData = new FormData();
          formData.append('file', pendingImage);
          const res = await fetch('/api/conversations/upload-attachment', {
            method: 'POST',
            body: formData,
            credentials: 'include',
          });
          if (!res.ok) throw new Error('Upload failed');
          const data = await res.json();
          imageUrl = data.url;
        } finally {
          setImageUploading(false);
        }
      }
      await sendMessage.mutateAsync({ conversationId: activeId, data: { body: text || ' ', imageUrl } as any });
      setDraft(''); // Only clear after confirmed delivery
      clearPendingImage();
      // Remove the localStorage draft for this conversation after successful send
      try { localStorage.removeItem(`msg_draft_${activeId}`); } catch {}
      refetchMessages();
      refetchList();
    } catch {
      setImageUploading(false);
      // Draft is intentionally preserved so user can retry without retyping
      toast({ title: 'Erreur', description: "Message non envoyé. Réessayez.", variant: 'destructive' });
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };


  const sendQuickMessage = async (text: string) => {
    if (!text || !activeId || sendMessage.isPending) return;
    try {
      await sendMessage.mutateAsync({ conversationId: activeId, data: { body: text } });
      refetchMessages();
      refetchList();
    } catch {
      toast({ title: 'Erreur', description: "Message non envoyé. Réessayez.", variant: 'destructive' });
    }
  };

  const handleBlock = () => {
    if (!activeConv) return;
    const otherId = activeConv.otherUser?.id;
    if (!otherId) return;
    const isDealer = (activeConv.otherUser as any)?.isDealer;
    const dealerName = activeConv.otherUser?.name ?? 'cette concession';
    if ((activeConv as any).isBlockedByMe) {
      unblockUser.mutate({ userId: otherId }, { onSuccess: () => refetchList() });
    } else {
      // Blocking a dealership blocks its owner account too — make that explicit
      if (isDealer && !window.confirm(`Bloquer ${dealerName} ?\n\nVous ne pourrez plus échanger avec cette concession, ni avec le compte de son propriétaire (y compris ses annonces personnelles).`)) return;
      blockUser.mutate({ userId: otherId }, { onSuccess: () => refetchList() });
    }
  };

  const handleReport = async () => {
    if (!activeConv || !reportReason.trim()) return;
    const otherId = activeConv.otherUser?.id;
    if (!otherId) return;

    if (reportMode === 'dispute') {
      setDisputePending(true);
      try {
        const token = localStorage.getItem('automoto_token') ?? '';
        const r = await fetch('/api/disputes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            reportedId: otherId,
            conversationId: activeConv.id,
            listingId: activeConv.listingId ?? undefined,
            reason: reportReason.trim(),
            details: disputeDetails.trim() || undefined,
          }),
        });
        if (!r.ok) throw new Error('Erreur');
        setReportOpen(false);
        setReportReason('');
        setDisputeDetails('');
        setReportMode('report');
        toast({ title: 'Litige ouvert', description: 'Notre équipe examinera ce litige sous 24h.' });
      } catch {
        toast({ title: 'Erreur', description: 'Impossible d\'ouvrir le litige. Réessayez.', variant: 'destructive' });
      } finally {
        setDisputePending(false);
      }
      return;
    }

    reportUser.mutate(
      { userId: otherId, data: { reason: reportReason.trim(), conversationId: activeConv.id } },
      {
        onSuccess: () => {
          setReportOpen(false);
          setReportReason('');
          setReportMode('report');
          toast({ title: 'Signalement envoyé', description: 'Notre équipe examinera ce signalement.' });
        },
      },
    );
  };

  const formatTime = (dt: string) => {
    const d = new Date(dt);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return sameDay
      ? time
      : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${time}`;
  };

  const userInitials = user?.name
    ? user.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    : user?.phone?.slice(-2) ?? '?';

  return (<>
    {/* ── Dark profile banner ──────────────────────────────────────────── */}
    <div className="bg-[#040e24] text-white">
      <div className="max-w-[1320px] mx-auto px-6 py-5 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-primary flex-shrink-0 overflow-hidden flex items-center justify-center text-primary-foreground font-bold text-lg">
          {(user as any)?.avatarUrl
            ? <img src={(user as any).avatarUrl} alt="" className="w-full h-full object-cover" />
            : <span>{userInitials}</span>
          }
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-base font-bold text-white leading-tight">{user?.name || 'Mon compte'}</h1>
          <p className="text-white/60 text-xs mt-0.5">{user?.phone}</p>
        </div>
        <div className="flex-shrink-0 text-right">
          <p className="text-xs text-white/60">
            {personalConvs.length} conversation{personalConvs.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>
    </div>

    {personalConvs.length === 0 && (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 text-muted-foreground">
        <MessageCircle className="w-12 h-12 opacity-30" />
        <p className="text-lg font-medium">Aucune conversation</p>
        <p className="text-sm text-center max-w-xs">Contactez un vendeur depuis une annonce pour commencer à discuter.</p>
        <Button variant="outline" onClick={() => setLocation('/listings')}>Parcourir les annonces</Button>
      </div>
    )}
    {personalConvs.length > 0 && (
    <div className="max-w-[1320px] mx-auto px-0 md:px-6 py-0 md:py-4">
      <div className="flex h-[calc(100dvh-12.5rem)] md:h-[calc(100dvh-15.5rem)] md:rounded-2xl border overflow-hidden bg-card">

        {/* ── Conversation list ─────────────────────────────────────────── */}
        <div className={`w-full md:w-80 flex-shrink-0 border-r flex flex-col ${activeId ? 'hidden md:flex' : 'flex'}`}>
          <div className="p-3 border-b space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-lg">Messages</h2>
              {personalConvs.some((c: any) => c.unreadCount > 0) && (
                <button
                  type="button"
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => {
                    personalConvs.filter((c: any) => c.unreadCount > 0).forEach((c: any) => {
                      markRead.mutate({ conversationId: c.id });
                    });
                    setTimeout(() => refetchList(), 300);
                  }}
                  title="Tout marquer comme lu"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Tout lu</span>
                </button>
              )}
            </div>
            <div className="relative">
              <input
                {...plainProps}
                type="text"
                value={convSearch}
                onChange={e => setConvSearch(e.target.value)}
                placeholder="Rechercher une conversation…"
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {(personalConvs.filter((conv: any) => {
              if (!convSearch.trim()) return true;
              const q = convSearch.toLowerCase();
              return (conv.listing?.title ?? '').toLowerCase().includes(q)
                || (conv.otherUser?.name ?? '').toLowerCase().includes(q);
            })).map((conv: any) => {
              const otherName = conv.otherUser?.name ?? 'Acheteur';
              const otherInitials = otherName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
              const thumb = conv.listing?.images?.[0];
              const isActive = conv.id === activeId;
              const hasUnread = conv.unreadCount > 0;
              const isSeller = conv.sellerId === user?.id;

              return (
                <button
                  key={conv.id}
                  onClick={() => setLocation(`/messages/${conv.id}`)}
                  className={`w-full text-left border-b transition-colors hover:bg-muted/40 ${isActive ? 'bg-primary/5 border-l-2 border-l-primary' : ''}`}
                >
                  {/* Vehicle banner */}
                  <div className="flex items-center gap-3 px-4 pt-3 pb-2">
                    <div className="w-16 h-14 rounded-xl overflow-hidden flex-shrink-0 bg-muted border">
                      {thumb
                        ? <img src={thumb} alt="" className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center text-xl">🚗</div>
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm leading-snug truncate ${hasUnread ? 'font-bold text-foreground' : 'font-semibold text-foreground'}`}>
                        {conv.listing?.title ?? 'Véhicule'}
                      </p>
                      {/* Buyer / seller identity */}
                      <div className="flex items-center gap-1.5 mt-1">
                        <div className="w-5 h-5 rounded-full bg-accent/20 flex-shrink-0 overflow-hidden flex items-center justify-center">
                          {conv.otherUser?.avatarUrl
                            ? <img src={conv.otherUser.avatarUrl} alt="" className="w-full h-full object-cover" />
                            : <span className="text-[9px] font-bold text-accent-foreground/70">{otherInitials}</span>
                          }
                        </div>
                        <span className="text-xs text-muted-foreground truncate">
                          <span className="font-medium text-foreground/70">{isSeller ? 'Acheteur' : 'Vendeur'} :</span> {otherName}
                        </span>
                        {hasUnread && (
                          <span className="ml-auto flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center">
                            {conv.unreadCount > 9 ? '9+' : conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* Last message + time */}
                  <div className="flex items-center justify-between gap-2 px-4 pb-3">
                    <p className={`text-xs truncate flex-1 ${hasUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                      {conv.lastMessage?.body ?? 'Démarrez la conversation…'}
                    </p>
                    <span className="text-[10px] text-muted-foreground flex-shrink-0">
                      {conv.lastMessage ? formatTime(conv.lastMessage.createdAt) : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Thread panel ──────────────────────────────────────────────── */}
        {activeId ? (
          <div className={`flex-1 flex flex-col ${activeId ? 'flex' : 'hidden md:flex'}`}>
            {/* Thread header */}
            <div className="px-4 py-3 border-b flex-shrink-0">
              <div className="flex items-start gap-3">
                <button className="md:hidden p-1 -ml-1 text-muted-foreground mt-1" onClick={() => window.history.back()}>
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-primary/10 flex-shrink-0 overflow-hidden flex items-center justify-center">
                  {activeConv?.otherUser?.avatarUrl
                    ? <img src={(activeConv?.otherUser as any).avatarUrl} alt="" className="w-full h-full object-cover" />
                    : <span className="text-primary font-bold text-sm">
                        {(activeConv?.otherUser?.name ?? '?')
                          .split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '?'}
                      </span>
                  }
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm leading-tight">
                    {activeConv?.otherUser?.name ?? 'Acheteur'}
                  </p>
                  {activeConv?.otherUser?.createdAt && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Membre depuis {new Date((activeConv as any).otherUser.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                    </p>
                  )}
                  {activeConv?.listing?.title && (
                    <div className="flex items-center gap-1.5 mt-1 min-w-0">
                      {(activeConv as any).listing?.images?.[0] && (
                        <img
                          src={(activeConv as any).listing.images[0]}
                          alt=""
                          className="w-8 h-8 rounded-md object-cover flex-shrink-0 border border-border"
                        />
                      )}
                      <p className="text-xs text-primary/80 truncate">📌 {activeConv.listing.title}</p>
                    </div>
                  )}
                  {(activeConv as any)?.listing?.status && (activeConv as any).listing.status !== 'live' && (
                    <div className={`mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${(activeConv as any).listing.status === 'sold' ? 'bg-orange-100 text-orange-700' : 'bg-muted text-muted-foreground'}`}>
                      {(activeConv as any).listing.status === 'sold' ? '✓ Vendu' :
                       (activeConv as any).listing.status === 'expired' ? '⏱ Annonce expirée' :
                       (activeConv as any).listing.status === 'rejected' ? '✗ Annonce retirée' : 'Annonce inactive'}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
                  <Button
                    size="icon"
                    variant="ghost"
                    className={`w-8 h-8 rounded-lg ${(activeConv as any)?.isBlockedByMe ? 'text-destructive' : 'text-muted-foreground hover:text-destructive'}`}
                    title={(activeConv as any)?.isBlockedByMe ? 'Débloquer' : 'Bloquer'}
                    onClick={handleBlock}
                  >
                    <Ban className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="w-8 h-8 rounded-lg text-muted-foreground hover:text-orange-500"
                    title="Signaler"
                    onClick={() => setReportOpen(true)}
                  >
                    <Flag className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive"
                    title="Supprimer la conversation"
                    disabled={deleteConversation.isPending}
                    onClick={() => { if (activeId && window.confirm('Supprimer cette conversation définitivement ?')) deleteConversation.mutate(activeId); }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Messages */}
            <div ref={messagesRef} className="flex-1 overflow-y-auto p-4 space-y-1">
              {(messages as any[]).length === 0 && !isLoadingMessages && (
                <div className="flex flex-col items-center justify-center h-full py-12 text-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
                    <MessageCircle className="w-7 h-7 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">Démarrez la conversation</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-[220px]">
                      {activeConv?.listing?.title
                        ? `Posez vos questions sur "${activeConv.listing.title}"`
                        : 'Envoyez votre premier message ci-dessous'}
                    </p>
                  </div>
                </div>
              )}
              {(() => {
                const dateLabel = (iso: string) => {
                  const d = new Date(iso);
                  const today = new Date(); today.setHours(0,0,0,0);
                  const yesterday = new Date(today); yesterday.setDate(today.getDate()-1);
                  const day = new Date(d); day.setHours(0,0,0,0);
                  if (day.getTime() === today.getTime()) return "Aujourd’hui";
                  if (day.getTime() === yesterday.getTime()) return "Hier";
                  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
                };
                let lastLabel: string | null = null;
                return (messages as any[]).map((msg: any, i: number) => {
                  const label = msg.createdAt ? dateLabel(msg.createdAt) : null;
                  const showDivider = label && label !== lastLabel;
                  if (showDivider) lastLabel = label;
                  const mine = msg.senderId === user?.id;
                  const nextMsg = (messages as any[])[i + 1];
                  const isLastInGroup = !nextMsg || nextMsg.senderId !== msg.senderId;
                  const avatarUrl  = mine ? (user as any)?.avatarUrl : activeConv?.otherUser?.avatarUrl;
                  const avatarName = mine ? (user?.name ?? '') : (activeConv?.otherUser?.name ?? '');
                  const avatarInitials = avatarName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '?';
                  const avatarBg = mine ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary';
                  const avatarNode = isLastInGroup ? (
                    <div className={`w-7 h-7 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center text-[10px] font-bold ${avatarBg}`}>
                      {avatarUrl
                        ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                        : avatarInitials}
                    </div>
                  ) : <div className="w-7 flex-shrink-0" />;
                  return (
                    <React.Fragment key={msg.id}>
                      {showDivider && (
                        <div className="flex items-center gap-3 py-2">
                          <div className="flex-1 h-px bg-border" />
                          <span className="text-[10px] text-muted-foreground font-medium px-2">{label}</span>
                          <div className="flex-1 h-px bg-border" />
                        </div>
                      )}
                      <div className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
                        {!mine && avatarNode}
                        <div className="flex flex-col gap-1 max-w-[72%]">
                          {(msg as any).documentUrl && (
                            <a
                              href={(msg as any).documentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 rounded-lg bg-black/10 px-2.5 py-2 mb-1 text-xs font-medium underline-offset-2 hover:underline"
                            >
                              <FileText className="w-4 h-4 flex-shrink-0" />
                              <span className="truncate max-w-[200px]">{(msg as any).documentName ?? 'Document'}</span>
                            </a>
                          )}
                          {msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt="Photo jointe"
                              className="max-w-48 rounded-lg cursor-pointer object-cover"
                              onClick={() => setLightboxUrl(msg.imageUrl)}
                            />
                          )}
                          <div className={`px-3 py-2 text-sm leading-relaxed ${
                            mine
                              ? 'bg-primary text-primary-foreground rounded-2xl rounded-br-sm'
                              : 'bg-muted text-foreground rounded-2xl rounded-bl-sm'
                          }`}>
                            <p className="whitespace-pre-wrap break-words">{
                              (() => {
                                const bodyText = msg.body?.trim() === '' ? null : msg.body;
                                if (!bodyText) return null;
                                const parts = bodyText.split(/(https?:\/\/[^\s]+)/g);
                                return parts.map((part: string, pi: number) =>
                                  /^https?:\/\//.test(part)
                                    ? <a key={pi} href={part} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 opacity-90 hover:opacity-100 break-all">{part}</a>
                                    : part
                                );
                              })()
                            }</p>
                            <p className={`text-[10px] mt-1 ${mine ? 'text-primary-foreground/60' : 'text-muted-foreground'} text-right flex items-center justify-end gap-1`}>
                              {formatTime(msg.createdAt)}
                              {mine && (
                                <CheckCheck className={`w-3 h-3 flex-shrink-0 ${msg.readAt ? 'text-blue-300' : 'opacity-50'}`} />
                              )}
                            </p>
                            {mine && msg.readAt && (
                              <span className='text-[10px] text-primary-foreground/50 text-right block'>Lu {new Date(msg.readAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                            )}
                          </div>
                          {/* Counter-offer actions for incoming buyer offers */}
                          {!mine && user && msg.body.startsWith('🤝 Offre de prix') && (() => {
                            const priceMatch = msg.body.match(/🤝 Offre de prix:\s*([\d\s]+)\s*FCFA/);
                            const offeredPrice = priceMatch ? priceMatch[1].replace(/\s/g, '') : null;
                            if (!offeredPrice) return null;
                            return (
                              <div className="flex flex-col gap-1">
                                {counterOfferMsgId !== msg.id ? (
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => sendQuickMessage(`J'accepte votre offre de ${offeredPrice} FCFA. Contactez-moi pour finaliser.`)}
                                      className="text-xs px-3 py-1 rounded-full bg-green-600 text-white hover:bg-green-700 transition-colors font-medium"
                                    >
                                      Accepter
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setCounterOfferMsgId(msg.id); setCounterPrice(''); }}
                                      className="text-xs px-3 py-1 rounded-full border border-foreground/30 text-foreground hover:bg-muted transition-colors font-medium"
                                    >
                                      Contre-offre
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex gap-2 items-center">
                                    <input
                                      type="number"
                                      min="0"
                                      placeholder="Votre prix"
                                      value={counterPrice}
                                      onChange={e => setCounterPrice(e.target.value)}
                                      className="w-28 text-xs border rounded-full px-3 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                                      autoFocus
                                    />
                                    <span className="text-xs text-muted-foreground">FCFA</span>
                                    <button
                                      type="button"
                                      disabled={!counterPrice || sendMessage.isPending}
                                      onClick={async () => {
                                        const price = parseInt(counterPrice, 10);
                                        if (!price || isNaN(price)) return;
                                        await sendQuickMessage(`🔄 Contre-offre: ${price.toLocaleString('fr-FR')} FCFA. Mon prix ferme pour cette annonce.`);
                                        setCounterOfferMsgId(null);
                                        setCounterPrice('');
                                      }}
                                      className="text-xs px-3 py-1 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium disabled:opacity-50"
                                    >
                                      Envoyer
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setCounterOfferMsgId(null); setCounterPrice(''); }}
                                      className="text-xs px-2 py-1 rounded-full border border-foreground/20 text-muted-foreground hover:bg-muted transition-colors"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                        {mine && avatarNode}
                      </div>
                    </React.Fragment>
                  );
                });
              })()}
              <div ref={bottomRef} />
            </div>

            {/* Blocked banners */}
            {(activeConv as any)?.isBlockedByMe && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-destructive/8 border-t text-destructive text-sm">
                <Ban className="w-4 h-4 flex-shrink-0" />
                <span>Vous avez bloqué cet utilisateur. <button className="underline font-medium" onClick={handleBlock}>Débloquer</button></span>
              </div>
            )}
            {(activeConv as any)?.isBlockedByThem && !(activeConv as any)?.isBlockedByMe && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-muted border-t text-muted-foreground text-sm">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>Vous ne pouvez plus envoyer de messages à cet utilisateur.</span>
              </div>
            )}

            {/* Input */}
            {!(activeConv as any)?.isBlockedByMe && !(activeConv as any)?.isBlockedByThem ? (
              <div className="border-t flex-shrink-0">
                {/* Quick-reply chips */}
                {activeId && (draft === '' || inputFocused) && (
                  <div className="flex gap-2 overflow-x-auto px-3 pt-2.5 pb-1 scrollbar-none">
                    {[
                      'Bonjour, le vehicule est-il encore disponible ?',
                      'Est-ce que le prix est negociable ?',
                      'Pouvez-vous me donner plus de details ?',
                      'Quand puis-je venir voir le vehicule ?',
                      'Je suis interesse. Comment proceder ?',
                    ].map(reply => (
                      <button
                        key={reply}
                        type="button"
                        onClick={() => {
                          setDraft(prev => prev ? prev + ' ' + reply : reply);
                          inputRef.current?.focus();
                        }}
                        className="flex-shrink-0 border rounded-full px-3 py-1 text-xs hover:bg-muted transition-colors whitespace-nowrap"
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                )}
                {pendingImagePreview && (
                  <div className="px-3 pt-2 flex items-start gap-2">
                    <div className="relative inline-block">
                      <img src={pendingImagePreview} alt="Aperçu" className="max-h-24 rounded-lg object-cover border" />
                      <button
                        type="button"
                        onClick={clearPendingImage}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-background border rounded-full flex items-center justify-center shadow-sm hover:bg-muted"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
                <div className="p-3 flex gap-2 items-end">
                <textarea
                  {...proseProps}
                  ref={inputRef}
                  value={draft}
                  onChange={e => { if (e.target.value.length <= 2000) setDraft(e.target.value); }}
                  onKeyDown={handleKey}
                  onFocus={() => setInputFocused(true)}
                  onBlur={e => { setInputFocused(false); const v = capSentences(e.target.value); if (v !== e.target.value && v.length <= 2000) setDraft(v); }}
                  placeholder="Votre message…"
                  rows={1}
                  className="flex-1 resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary min-h-[40px] max-h-32"
                  style={{ height: 'auto' }}
                  onInput={e => {
                    const el = e.currentTarget;
                    el.style.height = 'auto';
                    el.style.height = Math.min(el.scrollHeight, 128) + 'px';
                  }}
                />
                <div className="flex flex-col items-center justify-end gap-1 flex-shrink-0">
                  {draft.length > 1800 && (
                    <span className={`text-[10px] tabular-nums ${draft.length > 1950 ? 'text-destructive font-semibold' : 'text-muted-foreground'}`}>
                      {draft.length}/2000
                    </span>
                  )}
                  <div className="flex items-center gap-1">
                    <label className="cursor-pointer flex items-center justify-center h-10 w-10">
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageSelect} />
                      <ImagePlus className="w-5 h-5 text-muted-foreground hover:text-primary transition-colors" />
                    </label>
                    <Button
                      size="icon"
                      className="h-10 w-10 rounded-xl bg-primary"
                      onClick={handleSend}
                      disabled={(!draft.trim() && !pendingImage) || sendMessage.isPending || imageUploading}
                    >
                      {(sendMessage.isPending || imageUploading)
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : <Send className="w-4 h-4" />
                      }
                    </Button>
                  </div>
                </div>
                </div>
              </div>
            ) : (
              <div className="border-t p-3 flex-shrink-0">
                <div className="rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground text-center">
                  Messagerie désactivée
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="hidden md:flex flex-1 items-center justify-center text-muted-foreground">
            <div className="text-center">
              <MessageCircle className="w-10 h-10 opacity-20 mx-auto mb-3" />
              <p className="text-sm">Sélectionnez une conversation</p>
            </div>
          </div>
        )}
      </div>
    </div>
    )}

    {/* Report / Dispute dialog */}
    <Dialog open={reportOpen} onOpenChange={open => { setReportOpen(open); if (!open) { setReportReason(''); setDisputeDetails(''); setReportMode('report'); } }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-orange-500" />
            {reportMode === 'dispute'
              ? 'Signaler un litige'
              : (activeConv?.otherUser as any)?.isDealer
                ? `Signaler la concession ${activeConv?.otherUser?.name ?? ''}`.trim()
                : 'Signaler cet utilisateur'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          {/* Mode toggle */}
          <div className="flex gap-2 rounded-lg border p-1 bg-muted">
            <button
              type="button"
              onClick={() => { setReportMode('report'); setReportReason(''); setDisputeDetails(''); }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors ${reportMode === 'report' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Signalement utilisateur
            </button>
            <button
              type="button"
              onClick={() => { setReportMode('dispute'); setReportReason(''); setDisputeDetails(''); }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors ${reportMode === 'dispute' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Litige acheteur/vendeur
            </button>
          </div>

          <p className="text-sm text-muted-foreground">
            {reportMode === 'dispute'
              ? 'Décrivez le litige avec ce vendeur ou acheteur. Notre équipe vous contactera sous 24h.'
              : 'Décrivez le problème. Notre équipe examinera ce signalement sous 24h.'
            }
          </p>

          {reportMode === 'report' ? (
            <>
              <div className="space-y-2">
                {['Comportement inapproprié', 'Arnaque ou fraude', 'Harcèlement', 'Fausse annonce', 'Autre'].map(r => (
                  <button
                    key={r}
                    onClick={() => setReportReason(r)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm border transition-colors
                      ${reportReason === r ? 'border-primary bg-primary/5 text-primary font-medium' : 'border-transparent bg-muted hover:bg-muted/80'}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                {...proseProps}
                value={reportReason}
                onChange={e => setReportReason(e.target.value)}
                placeholder="Ou décrivez librement le problème…"
                rows={3}
                className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </>
          ) : (
            <>
              <div className="space-y-2">
                {['Paiement non reçu', 'Véhicule non conforme à l\'annonce', 'Vendeur ne répond plus', 'Acheteur ne s\'est pas présenté', 'Arnaque ou fraude', 'Autre'].map(r => (
                  <button
                    key={r}
                    onClick={() => setReportReason(r)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm border transition-colors
                      ${reportReason === r ? 'border-primary bg-primary/5 text-primary font-medium' : 'border-transparent bg-muted hover:bg-muted/80'}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                {...proseProps}
                value={reportReason}
                onChange={e => setReportReason(e.target.value)}
                placeholder="Raison du litige (obligatoire)…"
                rows={2}
                className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <textarea
                {...proseProps}
                value={disputeDetails}
                onChange={e => setDisputeDetails(e.target.value)}
                onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setDisputeDetails(v); }}
                placeholder="Détails supplémentaires (optionnel)…"
                rows={3}
                className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => { setReportOpen(false); setReportReason(''); setDisputeDetails(''); setReportMode('report'); }}>
            Annuler
          </Button>
          <Button
            className="bg-orange-500 hover:bg-orange-600 text-white"
            disabled={!reportReason.trim() || (reportMode === 'report' ? reportUser.isPending : disputePending)}
            onClick={handleReport}
          >
            {(reportMode === 'report' ? reportUser.isPending : disputePending)
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : reportMode === 'dispute' ? 'Ouvrir le litige' : 'Envoyer le signalement'
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Image lightbox */}
    {lightboxUrl && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
        onClick={() => setLightboxUrl(null)}
      >
        <button
          type="button"
          className="absolute top-4 right-4 text-white/80 hover:text-white"
          onClick={() => setLightboxUrl(null)}
        >
          <X className="w-8 h-8" />
        </button>
        <img
          src={lightboxUrl}
          alt="Photo en plein écran"
          className="max-w-[90vw] max-h-[90vh] rounded-lg object-contain"
          onClick={e => e.stopPropagation()}
        />
      </div>
    )}
  </>);
}
