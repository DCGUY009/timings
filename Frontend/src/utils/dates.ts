import type { SessionHistoryItem } from '../types';

// Helper to calculate daily consecutive practice streak from history items
export const calculateStreak = (history: SessionHistoryItem[], now: Date = new Date()): number => {
  if (!history || history.length === 0) return 0;

  const getLocalDateString = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  /**
   * Resolve a session to a local-timezone YYYY-MM-DD date string.
   *
   * Priority:
   *  1. `createdAt` — an ISO 8601 UTC string (e.g. "2026-06-02T06:45:00Z").
   *     new Date(isoString) is unambiguous; getFullYear/getMonth/getDate then
   *     read the user's LOCAL date — exactly what we want for streak purposes.
   *  2. Manual regex parse of the human-readable `timestamp` string
   *     (e.g. "Jun 2, 2026 • 9:00 AM") as LOCAL time so there is no UTC shift.
   */
  const resolveLocalDateStr = (item: SessionHistoryItem): string | null => {
    // --- path 1: ISO timestamp (preferred) ---
    if (item.createdAt) {
      const d = new Date(item.createdAt);
      if (!isNaN(d.getTime())) return getLocalDateString(d);
    }

    // --- path 2: parse human-readable string as local date ---
    const displayPart = item.timestamp.split('•')[0].trim();
    // Expected format: "Mon DD, YYYY" e.g. "Jun 2, 2026"
    const MONTHS: Record<string, number> = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11
    };
    const match = displayPart.match(/^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/);
    if (match) {
      const mo = MONTHS[match[1]];
      const day = parseInt(match[2], 10);
      const yr = parseInt(match[3], 10);
      if (mo !== undefined && !isNaN(day) && !isNaN(yr)) {
        // Construct as LOCAL midnight — no UTC shift
        const d = new Date(yr, mo, day);
        if (!isNaN(d.getTime())) return getLocalDateString(d);
      }
    }

    return null;
  };

  const loggedDates = Array.from(new Set(
    history
      .map(item => resolveLocalDateStr(item))
      .filter((d): d is string => d !== null)
  )).sort((a, b) => b.localeCompare(a)); // Descending order

  if (loggedDates.length === 0) return 0;

  const todayStr = getLocalDateString(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getLocalDateString(yesterday);

  const hasToday = loggedDates.includes(todayStr);
  const hasYesterday = loggedDates.includes(yesterdayStr);

  // Streak is only alive if the user practiced today OR yesterday
  if (!hasToday && !hasYesterday) {
    return 0;
  }

  let streak = 0;
  const checkDate = new Date(now);

  // If no session today but has one yesterday, start counting from yesterday
  if (!hasToday && hasYesterday) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  const logged = new Set(loggedDates);
  while (true) {
    const checkStr = getLocalDateString(checkDate);
    if (logged.has(checkStr)) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
};

/**
 * Human friendly "last run" label. New rows store an ISO timestamp; older rows
 * stored display strings such as "Today, 9:00 AM" which are shown as-is.
 */
export function formatLastExecuted(value: string | null | undefined, now: Date = new Date()): string | null {
  if (!value || value === 'Never') return null;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;

  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

/** Display string stored alongside each session, e.g. "Jun 2, 2026 • 9:00 AM". */
export function sessionDisplayTimestamp(d: Date = new Date()): string {
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}
