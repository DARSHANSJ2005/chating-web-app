import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Lock, Unlock, Shield } from 'lucide-react';
import type { EncryptedMessageRecord } from '../types';
import { buildCipherMaskPreview, decryptMessageText } from '../utils/crypto';
import { formatMessageTime, getMessageLockState } from '../utils/messageLifecycle';

interface MessageBubbleProps {
  message: EncryptedMessageRecord;
  isOwn: boolean;
  sharedKey: CryptoKey | null;
  nowMs: number;
}

export function MessageBubble({
  message,
  isOwn,
  sharedKey,
  nowMs,
}: MessageBubbleProps) {
  const [isHeld, setIsHeld] = useState(false);
  const [forceSealed, setForceSealed] = useState(false);
  const [plaintext, setPlaintext] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState(false);

  const effectiveStatus = getMessageLockState(
    message.createdAt,
    forceSealed ? message.createdAt + message.autoEncryptAfterSec * 1000 : nowMs,
    isHeld,
    message.autoEncryptAfterSec
  );

  useEffect(() => {
    let active = true;
    async function resolveText() {
      if (!effectiveStatus.isRevealed) {
        if (active) setPlaintext(null);
        return;
      }
      if (!sharedKey) return;
      try {
        const text = await decryptMessageText(message.ciphertext, message.iv, sharedKey);
        if (active) {
          setPlaintext(text);
          setDecryptError(false);
        }
      } catch {
        if (active) {
          setPlaintext(null);
          setDecryptError(true);
        }
      }
    }
    void resolveText();
    return () => {
      active = false;
    };
  }, [effectiveStatus.isRevealed, message.ciphertext, message.iv, sharedKey]);

  function startHold() {
    if (!effectiveStatus.isExpired) return;
    setIsHeld(true);
  }

  function endHold() {
    setIsHeld(false);
  }

  const cipherPreview = buildCipherMaskPreview(message.ciphertext);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
    >
      {effectiveStatus.state === 'sealed' ? (
        <button
          type="button"
          data-testid={`sealed-message-${message.id}`}
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              endHold();
            }
          }}
          onBlur={endHold}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`Encrypted message sent at ${formatMessageTime(message.createdAt)}. Press and hold to reveal original message.`}
          className={`group max-w-[82%] sm:max-w-[70%] text-left select-none touch-none rounded-2xl px-4 py-3 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
            isOwn
              ? 'bg-sky-50/90 dark:bg-sky-950/45 border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-100 hover:bg-sky-100/80 dark:hover:bg-sky-950/70'
              : 'bg-white dark:bg-[#0F1B2E] border-sky-200/80 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 hover:bg-sky-50/60 dark:hover:bg-[#14233A]'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-medium text-sky-600 dark:text-sky-400 mb-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Temporarily encrypted · Hold to reveal</span>
          </div>
          <p
            aria-hidden="true"
            className="font-mono text-xs tracking-wider text-slate-400 dark:text-slate-500 blur-[1.5px] group-hover:blur-[1px] transition-all break-all"
          >
            {cipherPreview}
          </p>
        </button>
      ) : (
        <div
          data-testid={`revealed-message-${message.id}`}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              endHold();
            }
          }}
          className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-3 transition-shadow ${
            effectiveStatus.state === 'holding'
              ? 'ring-2 ring-sky-400 dark:ring-sky-500 select-none'
              : ''
          } ${
            isOwn
              ? 'bg-sky-500 dark:bg-sky-600 text-white shadow-sm shadow-sky-500/15'
              : 'bg-white dark:bg-[#101E33] text-slate-900 dark:text-slate-100 border border-sky-100 dark:border-slate-800'
          }`}
        >
          {effectiveStatus.state === 'holding' && (
            <div
              className={`flex items-center gap-1.5 text-[11px] font-medium mb-1 ${
                isOwn ? 'text-sky-100' : 'text-sky-600 dark:text-sky-400'
              }`}
            >
              <Unlock className="w-3 h-3" />
              <span>Revealed while holding · Release to re-lock</span>
            </div>
          )}

          <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
            {decryptError
              ? 'Unable to decrypt with this device key.'
              : plaintext ?? 'Decrypting...'}
          </p>
        </div>
      )}

      <div className="mt-1 px-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
        <span>{formatMessageTime(message.createdAt)}</span>
        {effectiveStatus.state === 'fresh' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-sky-600 dark:text-sky-400">
              Locks in {effectiveStatus.secondsRemaining}s
            </span>
            <button
              type="button"
              onClick={() => setForceSealed(true)}
              aria-label="Lock message now"
              title="Lock message now"
              className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <Shield className="w-3 h-3" />
              <span>Lock</span>
            </button>
          </>
        )}
        {effectiveStatus.state === 'sealed' && (
          <>
            <span aria-hidden="true">·</span>
            <span>Sealed</span>
          </>
        )}
      </div>
    </motion.div>
  );
}
