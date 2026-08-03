import React, { useState, useEffect, useRef } from 'react';
import { useParams, useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import {
  useGetConversations,
  useGetConversationMessages,
  useSendMessage,
  useMarkConversationRead,
  useInitiateCall,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { MessageCircle, Phone, ChevronLeft, Send, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function MessagesPage() {
  const { id } = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const activeId = id ? parseInt(id, 10) : null;

  const { data: conversations = [], refetch: refetchList } = useGetConversations({
    query: { refetchInterval: 10000 },
  });

  const { data: messages = [], refetch: refetchMessages } = useGetConversationMessages(
    activeId ?? 0,
    { query: { enabled: !!activeId, refetchInterval: 5000 } },
  );

  const sendMessage = useSendMessage();
  const markRead = useMarkConversationRead();
  const initiateCall = useInitiateCall();

  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeConv = conversations.find((c: any) => c.id === activeId);

  // Mark as read when opening a thread
  useEffect(() => {
    if (activeId) {
      markRead.mutate({ conversationId: activeId }, { onSuccess: () => refetchList() });
    }
  }, [activeId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || !activeId) return;
    setDraft('');
    await sendMessage.mutateAsync(
      { conversationId: activeId, data: { body: text } },
      {
        onSuccess: () => { refetchMessages(); refetchList(); },
        onError: () => toast({ title: 'Erreur', description: "Message non envoyé", variant: 'destructive' }),
      },
    );
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleCall = async (convId: number) => {
    initiateCall.mutate(
      { conversationId: convId },
      {
        onSuccess: (data) => {
          toast({
            title: 'Session d\'appel créée',
            description: `Appelez le ${data.dialNumber} — votre numéro restera masqué.`,
          });
        },
        onError: () => {
          toast({ title: 'Appel masqué indisponible en mode dev', description: 'Configurez TWILIO_PROXY_SERVICE_SID pour activer.' });
        },
      },
    );
  };

  const formatTime = (dt: string) => {
    const d = new Date(dt);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  };

  // ── Empty state ────────────────────────────────────────────────────────
  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-muted-foreground">
        <MessageCircle className="w-12 h-12 opacity-30" />
        <p className="text-lg font-medium">Aucune conversation</p>
        <p className="text-sm text-center max-w-xs">Contactez un vendeur depuis une annonce pour commencer à discuter.</p>
        <Button variant="outline" onClick={() => setLocation('/listings')}>Parcourir les annonces</Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-0 md:px-4 py-0 md:py-8 max-w-5xl">
      <div className="flex h-[calc(100dvh-4rem)] md:h-[calc(100dvh-8rem)] md:rounded-2xl border overflow-hidden bg-card">

        {/* ── Conversation list ─────────────────────────────────────────── */}
        <div className={`w-full md:w-80 flex-shrink-0 border-r flex flex-col ${activeId ? 'hidden md:flex' : 'flex'}`}>
          <div className="p-4 border-b">
            <h2 className="font-semibold text-lg">Messages</h2>
          </div>
          <div className="flex-1 overflow-y-auto">
            {conversations.map((conv: any) => {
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
                        <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                          <span className="text-[9px] font-bold text-accent-foreground/70">{otherInitials}</span>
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
                <button className="md:hidden p-1 -ml-1 text-muted-foreground mt-1" onClick={() => setLocation('/messages')}>
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-primary font-bold text-sm">
                    {(activeConv?.otherUser?.name ?? '?')
                      .split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '?'}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm leading-tight">
                    {activeConv?.otherUser?.name ?? 'Acheteur'}
                  </p>
                  {activeConv?.otherUser?.createdAt && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Membre depuis {new Date(activeConv.otherUser.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                    </p>
                  )}
                  {activeConv?.listing?.title && (
                    <p className="text-xs text-primary/80 mt-0.5 truncate">
                      📌 {activeConv.listing.title}
                    </p>
                  )}
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  className="flex-shrink-0 gap-1.5 mt-0.5"
                  onClick={() => handleCall(activeId)}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Appel masqué</span>
                </Button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {(messages as any[]).map((msg: any) => {
                const mine = msg.senderId === user?.id;
                return (
                  <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm leading-relaxed ${
                      mine
                        ? 'bg-primary text-primary-foreground rounded-br-sm'
                        : 'bg-muted text-foreground rounded-bl-sm'
                    }`}>
                      <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                      <p className={`text-[10px] mt-1 ${mine ? 'text-primary-foreground/60' : 'text-muted-foreground'} text-right`}>
                        {formatTime(msg.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <div className="border-t p-3 flex gap-2 items-end flex-shrink-0">
              <textarea
                ref={inputRef}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={handleKey}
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
              <Button
                size="icon"
                className="h-10 w-10 rounded-xl flex-shrink-0 bg-primary"
                onClick={handleSend}
                disabled={!draft.trim() || sendMessage.isPending}
              >
                {sendMessage.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <Send className="w-4 h-4" />
                }
              </Button>
            </div>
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
  );
}
