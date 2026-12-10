import { useMemo, useState } from 'react';
import { Bell, Lock, Moon, Search, Sun, UserPlus } from 'lucide-react';
import type { ChatRecord, ThemeMode, UserPublicProfile } from '../types';
import { formatRelativeTime } from '../utils/messageLifecycle';
import { Avatar } from './Avatar';

interface ChatSidebarProps {
  currentUser: UserPublicProfile;
  users: UserPublicProfile[];
  chats: ChatRecord[];
  activeChatId: string | null;
  unreadNotifications: number;
  unreadByChat: Record<string, number>;
  theme: ThemeMode;
  onSelectChat: (chatId: string) => void;
  onStartChatWithUser: (peerUid: string) => void;
  onOpenProfile: () => void;
  onOpenNotifications: () => void;
  onToggleTheme: () => void;
}

export function ChatSidebar({
  currentUser,
  users,
  chats,
  activeChatId,
  unreadNotifications,
  unreadByChat,
  theme,
  onSelectChat,
  onStartChatWithUser,
  onOpenProfile,
  onOpenNotifications,
  onToggleTheme,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const usersMap = useMemo(() => {
    const map = new Map<string, UserPublicProfile>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const chatByPeer = useMemo(() => {
    const map = new Map<string, ChatRecord>();
    for (const chat of chats) {
      const peerId = chat.participantIds.find((id) => id !== currentUser.uid);
      if (peerId) map.set(peerId, chat);
    }
    return map;
  }, [chats, currentUser.uid]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredChats = useMemo(() => {
    return chats.filter((chat) => {
      const peerId = chat.participantIds.find((id) => id !== currentUser.uid);
      const peer = peerId ? usersMap.get(peerId) : undefined;
      if (!peer) return false;
      if (!normalizedQuery) return true;
      return (
        peer.displayName.toLowerCase().includes(normalizedQuery) ||
        peer.username.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [chats, currentUser.uid, normalizedQuery, usersMap]);

  const discoverableNewContacts = useMemo(() => {
    return users.filter((u) => {
      if (u.uid === currentUser.uid) return false;
      if (chatByPeer.has(u.uid)) return false;
      if (!normalizedQuery) return true;
      return (
        u.displayName.toLowerCase().includes(normalizedQuery) ||
        u.username.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [users, currentUser.uid, chatByPeer, normalizedQuery]);

  return (
    <aside
      aria-label="Conversations sidebar"
      className="w-full lg:w-[340px] xl:w-[360px] shrink-0 h-full flex flex-col bg-white dark:bg-[#0B1422] border-r border-sky-100 dark:border-slate-800/90"
    >
      <div className="px-4 py-3.5 border-b border-sky-100 dark:border-slate-800/90 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label={`Open profile for ${currentUser.displayName}`}
          className="min-h-[44px] flex items-center gap-3 text-left rounded-xl px-1.5 py-1 hover:bg-sky-50 dark:hover:bg-slate-800/60 transition-colors min-w-0"
        >
          <Avatar
            name={currentUser.displayName}
            avatarUrl={currentUser.avatarUrl}
            status={currentUser.status}
            size="sm"
            showStatus
          />
          <div className="min-w-0">
            <div className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
              {currentUser.displayName}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              @{currentUser.username}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={`Notifications${unreadNotifications > 0 ? `, ${unreadNotifications} unread` : ''}`}
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800/70 transition-colors"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifications > 0 && (
              <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800/70 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5 text-sky-400" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="p-3 border-b border-sky-100/80 dark:border-slate-800/70">
        <label htmlFor="sidebar-search" className="sr-only">
          Search people and encrypted chats
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="sidebar-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search people or @username..."
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-sky-50/70 dark:bg-[#0F1B2E] border border-sky-100 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35 focus:border-sky-400"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-sky-50 dark:divide-slate-800/50">
        {filteredChats.length === 0 && discoverableNewContacts.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {normalizedQuery ? 'No matching conversations' : 'No contacts available yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {normalizedQuery
                ? 'Try searching for another username or clear your filter.'
                : `Share @${currentUser.username} or create another account in a second window to start an encrypted chat.`}
            </p>
          </div>
        ) : (
          <>
            {filteredChats.map((chat) => {
              const peerId = chat.participantIds.find((id) => id !== currentUser.uid)!;
              const peer = usersMap.get(peerId);
              if (!peer) return null;
              const isActive = chat.chatId === activeChatId;
              const unreadCount = unreadByChat[chat.chatId] || 0;

              return (
                <button
                  key={chat.chatId}
                  type="button"
                  onClick={() => onSelectChat(chat.chatId)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors min-h-[68px] ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'hover:bg-sky-50/50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <Avatar
                    name={peer.displayName}
                    avatarUrl={peer.avatarUrl}
                    status={peer.status}
                    size="md"
                    showStatus
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          isActive
                            ? 'text-sky-800 dark:text-sky-200'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {peer.displayName}
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                        {formatRelativeTime(chat.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-sky-500 shrink-0" />
                        <span>
                          {chat.lastMessageCipher
                            ? 'Encrypted message'
                            : `@${peer.username}`}
                        </span>
                      </span>
                      {unreadCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            {discoverableNewContacts.length > 0 && (
              <div className="pt-3 pb-2">
                <div className="px-4 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Start new encrypted chat
                </div>
                {discoverableNewContacts.map((person) => (
                  <button
                    key={person.uid}
                    type="button"
                    onClick={() => onStartChatWithUser(person.uid)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-sky-50/50 dark:hover:bg-slate-800/40 transition-colors min-h-[60px]"
                  >
                    <Avatar
                      name={person.displayName}
                      avatarUrl={person.avatarUrl}
                      status={person.status}
                      size="sm"
                      showStatus
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {person.displayName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{person.username}
                      </div>
                    </div>
                    <UserPlus className="w-4 h-4 text-sky-500 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
