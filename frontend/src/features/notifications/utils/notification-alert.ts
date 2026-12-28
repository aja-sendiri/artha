import type { NotificationItem } from '@/features/notifications/types/schema';

const CHIME_NOTES = [
  { frequency: 880, delay: 0 },
  { frequency: 1174.66, delay: 0.18 },
] as const;
const NOTE_SECONDS = 0.5;
const VIBRATION_PATTERN = [200, 100, 200];

let audioContext: AudioContext | null = null;

export function unlockNotificationSound(): void {
  if (typeof AudioContext === 'undefined') return;
  audioContext ??= new AudioContext();
  if (audioContext.state !== 'running') void audioContext.resume().catch(() => undefined);
}

export function playNotificationAlert(): void {
  if ('vibrate' in navigator) navigator.vibrate(VIBRATION_PATTERN);
  if (audioContext?.state !== 'running') return;
  for (const { frequency, delay } of CHIME_NOTES) {
    const start = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    oscillator.type = 'triangle';
    gain.gain.setValueAtTime(0.9, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + NOTE_SECONDS);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + NOTE_SECONDS);
  }
}

export function trackLatestNotification(
  items: readonly NotificationItem[],
  previousLatestMs: number | null,
): { readonly latestMs: number; readonly hasNew: boolean } {
  const latestMs = previousLatestMs ?? 0;
  return {
    latestMs: Math.max(latestMs, ...items.map((item) => Date.parse(item.created_at))),
    hasNew:
      previousLatestMs !== null &&
      items.some((item) => !item.is_read && Date.parse(item.created_at) > latestMs),
  };
}
