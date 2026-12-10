import { useState } from 'react';
import type { AvailabilityStatus } from '../types';

interface AvatarProps {
  name: string;
  avatarUrl?: string;
  status?: AvailabilityStatus;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showStatus?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const STATUS_COLORS: Record<AvailabilityStatus, string> = {
  available: 'bg-sky-500',
  busy: 'bg-rose-500',
  away: 'bg-amber-500',
};

export function Avatar({
  name,
  avatarUrl,
  status = 'available',
  size = 'md',
  showStatus = false,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'C';

  const hasValidImg = Boolean(avatarUrl) && !imgFailed;

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]}`}>
      {hasValidImg ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-full object-cover border border-sky-100 dark:border-slate-700/80 bg-sky-50 dark:bg-slate-800"
        />
      ) : (
        <div
          aria-hidden="true"
          className="w-full h-full rounded-full flex items-center justify-center font-display font-semibold bg-gradient-to-br from-sky-100 to-sky-200 dark:from-sky-900/70 dark:to-slate-800 text-sky-800 dark:text-sky-200 border border-sky-200/80 dark:border-sky-800/60 select-none"
        >
          {initials}
        </div>
      )}
      {showStatus && (
        <span
          title={`Status: ${status}`}
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-white dark:ring-[#0D1726] ${STATUS_COLORS[status]}`}
        />
      )}
    </div>
  );
}
