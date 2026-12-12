// A filtered engine note and short arcade cues. Created only after a gesture.
export function createMotor() {
  const context = new AudioContext();
  const motor = context.createOscillator();
  motor.type = "triangle";
  const level = context.createGain();
  level.gain.value = 0;
  motor.connect(level).connect(context.destination);
  motor.start();
  let lastEvent = "";
  return {
    update(speed: number, event: string, volume: number) {
      const now = context.currentTime;
      motor.frequency.setTargetAtTime(48 + speed * 0.88, now, 0.08);
      level.gain.setTargetAtTime(volume * Math.min(0.14, speed * 0.003), now, 0.06);
      if (event && event !== lastEvent && volume > 0) {
        const notes = event.startsWith("+") ? [523, 659, 784, 1047] : [523, 784];
        notes.forEach((frequency, i) => {
          const note = context.createOscillator();
          const gain = context.createGain();
          const start = now + i * 0.085;
          note.frequency.value = frequency;
          gain.gain.setValueAtTime(volume * 0.18, start);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
          note.connect(gain).connect(context.destination);
          note.start(start);
          note.stop(start + 0.27);
        });
      }
      lastEvent = event;
    },
    close() {
      void context.close();
    },
  };
}
