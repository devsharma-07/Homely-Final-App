/** Three soft rising beeps, made with the Web Audio API so there's no sound file to load. */
function playChime() {
  const AudioContextClass = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    const audio = new AudioContextClass();
    [0, 0.28, 0.56].forEach((offset, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 660 + index * 220;
      gain.gain.setValueAtTime(0.0001, audio.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + offset + 0.24);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(audio.currentTime + offset);
      oscillator.stop(audio.currentTime + offset + 0.26);
    });
    setTimeout(() => void audio.close(), 1200);
  } catch {
    // Some browsers block sound until the page has been tapped; the on-screen banner still shows.
  }
}

/** Chime and vibrate (on phones that support it) when a cooking timer finishes. */
export function alertTimerDone() {
  playChime();
  try {
    navigator.vibrate?.([200, 100, 200, 100, 400]);
  } catch {
    // Vibration isn't available on laptops or iPhones; nothing else to do.
  }
}
