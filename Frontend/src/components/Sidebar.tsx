import { ChartNoAxesColumn, House, ListVideo, Settings } from 'lucide-react';
import type { ActiveScreen, User } from '../types';
import Avatar from './Avatar';
import Logo from './ui/Logo';

interface Props {
  currentScreen: ActiveScreen;
  onNavigate: (screen: ActiveScreen) => void;
  user: User | null;
  /** The editor has its own bar and needs the room on phones */
  hideTabBar?: boolean;
}

const ITEMS = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'routines', label: 'Routines', icon: ListVideo },
  { id: 'history', label: 'Progress', icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

export default function Sidebar({ currentScreen, onNavigate, user, hideTabBar }: Props) {
  const isActive = (id: ActiveScreen) => currentScreen === id || (id === 'routines' && currentScreen === 'edit-routine');

  return (
    <>
      <aside className="hidden md:flex flex-col w-60 shrink-0 h-dvh sticky top-0 border-r border-line px-3 py-6">
        <button type="button" onClick={() => onNavigate('dashboard')} className="flex items-center gap-2.5 px-3 mb-8 text-xl font-semibold tracking-tight">
          <Logo className="w-7 h-7" />
          Timings
        </button>
        <nav aria-label="Main" className="space-y-1">
          {ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={isActive(id) ? 'page' : undefined}
              onClick={() => onNavigate(id)}
              className={`w-full min-h-11 flex items-center gap-3 px-3 rounded-xl text-left font-medium transition-colors ${isActive(id) ? 'bg-raised text-ink' : 'text-ink-2 hover:text-ink hover:bg-surface'}`}
            >
              <Icon className="w-5 h-5" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
        <button type="button" onClick={() => onNavigate('settings')} aria-label="Account settings" className="mt-auto flex items-center gap-3 p-3 rounded-xl text-left hover:bg-surface transition-colors">
          <Avatar user={user} className="w-9 h-9 text-base" />
          <span className="min-w-0 truncate font-medium">{user?.name}</span>
        </button>
      </aside>

      {!hideTabBar && (
        <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-40 flex bg-bg border-t border-line px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          {ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={isActive(id) ? 'page' : undefined}
              onClick={() => onNavigate(id)}
              className={`flex-1 min-h-13 flex flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium ${isActive(id) ? 'text-accent' : 'text-ink-3'}`}
            >
              <Icon className="w-6 h-6" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}
