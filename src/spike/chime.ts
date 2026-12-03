// spike/chime: the phone plays a chime carrying 16 random bytes; the laptop listens and shows what
// it heard. A test of the chime (src/chime/modem.ts) from one device's speaker to another's
// microphone, before Devices uses it.
import { chime, Listener } from '../chime/modem.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const grouped = (h: string): string => h.match(/.{4}/g)?.join(' ') ?? h;

// ---------- play ----------
let ctx: AudioContext | null = null;
let repeat: number | undefined;
let plays = 0;
function audio(): AudioContext {
  // Safari on iPhone: play even with the silent switch on
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';
  ctx ??= new AudioContext();
  void ctx.resume();
  return ctx;
}
function playOnce(): void {
  const c = audio();
  const payload = crypto.getRandomValues(new Uint8Array(16));
  const x = chime(payload, c.sampleRate);
  const buf = c.createBuffer(1, x.length, c.sampleRate);
  buf.copyToChannel(x, 0);
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.value = Number($<HTMLInputElement>('vol').value);
  src.connect(gain).connect(c.destination);
  src.start();
  plays++;
  $('played').textContent = `${plays}. ${grouped(hex(payload))}`;
}
$('play').addEventListener('click', () => {
  playOnce();
});
$('repeat').addEventListener('click', () => {
  if (repeat !== undefined) {
    clearInterval(repeat);
    repeat = undefined;
    $('repeat').textContent = 'Repeat every 5 s';
    return;
  }
  playOnce();
  repeat = window.setInterval(playOnce, 5000);
  $('repeat').textContent = 'Stop';
});

// ---------- listen ----------
const WORKLET = `registerProcessor('tap', class extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
});`;
let heardCount = 0;
$('listen').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('listen');
  btn.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const c = audio();
    await c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
    const node = new AudioWorkletNode(c, 'tap');
    c.createMediaStreamSource(stream).connect(node);
    const t0 = performance.now();
    const listener = new Listener(c.sampleRate, 16, (payload) => {
      heardCount++;
      const li = document.createElement('li');
      li.textContent = `${((performance.now() - t0) / 1000).toFixed(1)} s  ${grouped(hex(payload))}`;
      $('heard').prepend(li);
      $('count').textContent = `heard ${heardCount}`;
    });
    let chunks = 0;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      chunks++;
      listener.push(e.data);
    };
    // for testing from outside: what has arrived
    Object.assign(window, { chime: { listener, chunks: () => chunks, make: chime } });
    const meter = $('meter');
    const draw = (): void => {
      meter.style.width = `${Math.min(100, listener.level * 400)}%`;
      requestAnimationFrame(draw);
    };
    draw();
    btn.textContent = `Listening (${c.sampleRate} Hz)`;
  } catch (err) {
    btn.disabled = false;
    $('count').textContent = `could not listen: ${err instanceof Error ? err.message : String(err)}`;
  }
});
