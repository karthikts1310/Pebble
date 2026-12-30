
class MeetingPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = [];
    this.phase = 0;
    this.previous = 0;
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    const ratio = sampleRate / 16000;
    for (const sample of input) {
      this.phase += 1;
      if (this.phase >= ratio) {
        this.phase -= ratio;
        const value = Math.max(-1, Math.min(1, sample));
        this.samples.push(value < 0 ? value * 32768 : value * 32767);
        if (this.samples.length === 1600) {
          const pcm = new Int16Array(this.samples);
          this.port.postMessage(pcm.buffer, [pcm.buffer]);
          this.samples = [];
        }
      }
    }
    return true;
  }
}
registerProcessor("meeting-pcm", MeetingPcmProcessor);
