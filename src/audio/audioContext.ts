/** Ein gemeinsamer AudioContext für Musik und Soundeffekte. Wird erst bei der ersten Nutzung angelegt. */
let ctx: AudioContext | null = null;

export function audioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

/** Browser verlangen eine Nutzereingabe, bevor Ton erlaubt ist; bei jeder Eingabe aufrufen. */
export function resumeAudio(): void {
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}
