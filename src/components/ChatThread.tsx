import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Info,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { EncryptedMessageRecord, UserPublicProfile } from '../types';
import { Avatar } from './Avatar';
import { MessageBubble } from './MessageBubble';

interface ChatThreadProps {
  currentUser: UserPublicProfile;
  peer: UserPublicProfile | null;
  messages: EncryptedMessageRecord[];
  sharedKey: CryptoKey | null;
  safetyFingerprint: string;
  isPeerTyping: boolean;
  isMuted: boolean;
  showInfoPanel: boolean;
  onBackToList: () => void;
  onToggleMute: () => void;
  onToggleInfoPanel: () => void;
  onSendMessage: (plaintext: string) => Promise<void>;
}

export function ChatThread({
  currentUser,
  peer,
  messages,
  sharedKey,
  safetyFingerprint,
  isPeerTyping,
  isMuted,
  showInfoPanel,
  onBackToList,
  onToggleMute,
  onToggleInfoPanel,
  onSendMessage,
}: ChatThreadProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const hasFreshMessages = messages.some(
    (m) => nowMs - m.createdAt < (m.autoEncryptAfterSec || 60) * 1000
  );

  useEffect(() => {
    setNowMs(Date.now());
    if (!hasFreshMessages) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasFreshMessages, messages.length]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isPeerTyping, peer?.uid]);

  if (!peer) {
    return (
      <main className="flex-1 h-full flex items-center justify-center bg-[#F4F9FF] dark:bg-[#070D17] p-8">
        <div className="max-w-sm text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-100 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Select a conversation
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            All chats are end-to-end encrypted and automatically seal messages 1 minute after delivery. Your handle is{' '}
            <span className="font-medium text-sky-600 dark:text-sky-400">@{currentUser.username}</span>.
          </p>
        </div>
      </main>
    );
  }

  async function submitDraft() {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setDraft('');
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitDraft();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitDraft();
    }
  }

  return (
    <main className="flex-1 h-full flex flex-col bg-[#F4F9FF] dark:bg-[#070D17] min-w-0">
      <header className="px-4 sm:px-6 py-3 bg-white/95 dark:bg-[#0B1422]/95 backdrop-blur-md border-b border-sky-100 dark:border-slate-800/90 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Back to conversations"
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <Avatar
            name={peer.displayName}
            avatarUrl={peer.avatarUrl}
            status={peer.status}
            size="md"
            showStatus
          />

          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
              {peer.displayName}
            </h1>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="capitalize">{peer.status}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>End-to-end encrypted</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? `Unmute ${peer.displayName}` : `Mute ${peer.displayName}`}
            title={isMuted ? 'Unmute conversation notifications' : 'Mute conversation notifications'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800/70 transition-colors"
          >
            {isMuted ? (
              <BellOff className="w-5 h-5 text-slate-400 dark:text-slate-500" />
            ) : (
              <Bell className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleInfoPanel}
            aria-label={showInfoPanel ? 'Close conversation details' : 'Open conversation details'}
            aria-expanded={showInfoPanel}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors ${
              showInfoPanel
                ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800/70'
            }`}
          >
            <Info className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="max-w-xl mx-auto text-center py-3 px-4 rounded-2xl bg-white/80 dark:bg-[#0D1726]/90 border border-sky-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400 space-y-1">
          <div className="font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-sky-500" />
            <span>Encrypted channel with {peer.displayName}</span>
          </div>
          <p>
            Safety key <span className="font-mono text-slate-700 dark:text-slate-300">{safetyFingerprint}</span> · Messages auto-seal 1 minute after sending. Hold any sealed message to reveal it.
          </p>
        </div>

        {messages.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            No messages yet. Send the first encrypted note to {peer.displayName}.
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isOwn={msg.senderId === currentUser.uid}
                sharedKey={sharedKey}
                nowMs={nowMs}
              />
            ))}
          </div>
        )}

        {isPeerTyping && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-2 text-xs text-sky-600 dark:text-sky-400 px-1"
          >
            <span>{peer.displayName} is typing an encrypted reply...</span>
          </motion.div>
        )}

        <div ref={scrollEndRef} />
      </div>

      <form
        onSubmit={handleFormSubmit}
        className="px-4 sm:px-6 py-3.5 bg-white dark:bg-[#0B1422] border-t border-sky-100 dark:border-slate-800/90 shrink-0"
      >
        <div className="flex items-end gap-2.5">
          <div className="flex-1">
            <label htmlFor="chat-composer" className="sr-only">
              Write an encrypted message to {peer.displayName}
            </label>
            <textarea
              id="chat-composer"
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${peer.displayName} (auto-seals in 60s)...`}
              className="w-full min-h-[44px] max-h-32 px-4 py-2.5 rounded-xl bg-sky-50/70 dark:bg-[#0F1B2E] border border-sky-200/80 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/35 focus:border-sky-500"
            />
          </div>

          <button
            type="submit"
            disabled={!draft.trim() || sending || !sharedKey}
            aria-label="Send encrypted message"
            className="min-h-[44px] px-4 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:bg-sky-100 disabled:text-sky-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-sky-500/20 disabled:shadow-none"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>
    </main>
  );
}
