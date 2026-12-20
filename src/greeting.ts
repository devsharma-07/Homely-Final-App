/** "Good evening, Dev", by the time of day; without a name for accounts that have none. */
export function greeting(name: string, now: Date = new Date()): string {
  const hour = now.getHours();
  const part = hour < 5 ? "evening" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  return name ? `Good ${part}, ${name}` : `Good ${part}`;
}
