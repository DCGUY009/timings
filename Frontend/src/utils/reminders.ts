const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** [1..7] with 1 = Monday, as "Every day", "Weekdays", "Weekends" or "Mon, Wed" */
export function describeDays(days: number[]): string {
  const key = [...days].sort().join('');
  if (key === '1234567') return 'Every day';
  if (key === '12345') return 'Weekdays';
  if (key === '67') return 'Weekends';
  return [...days].sort().map((d) => NAMES[d - 1]).join(', ');
}

/** "07:30" as "7:30 AM" */
export function formatTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
