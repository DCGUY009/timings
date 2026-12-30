import type { User } from '../types';

/** Ids are stored with the account, so they keep their original names. */
export const AVATAR_COLORS: { id: string; name: string; color: string }[] = [
  { id: 'zen', name: 'Green', color: '#a9d68a' },
  { id: 'work', name: 'Lavender', color: '#b3b8ff' },
  { id: 'hiit', name: 'Amber', color: '#f0c27b' },
  { id: 'flow', name: 'Aqua', color: '#86d7e0' },
];

export default function Avatar({ user, className = 'w-10 h-10 text-base' }: { user: User | null; className?: string }) {
  const color = (AVATAR_COLORS.find((a) => a.id === user?.avatarId) ?? AVATAR_COLORS[0]!).color;
  return (
    <span aria-hidden className={`${className} shrink-0 grid place-items-center rounded-full font-semibold text-black/85`} style={{ backgroundColor: color }}>
      {(user?.name || user?.email || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}
