/*
 * Sons da comemoração, sintetizados no navegador (sem arquivo de áudio):
 * uma fanfarra curta e uma salva de palmas feita de estalos de ruído.
 * Tudo aqui só roda no browser (chamado a partir de efeitos e cliques).
 */
let ctx: AudioContext | null = null;

function contexto(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function nota(c: AudioContext, freq: number, inicio: number, dur: number, vol = 0.18) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "triangle";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, inicio);
  g.gain.linearRampToValueAtTime(vol, inicio + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, inicio + dur);
  o.connect(g).connect(c.destination);
  o.start(inicio);
  o.stop(inicio + dur + 0.05);
}

let ruido: AudioBuffer | null = null;
function bufferDeRuido(c: AudioContext) {
  if (ruido) return ruido;
  ruido = c.createBuffer(1, Math.floor(c.sampleRate * 0.08), c.sampleRate);
  const d = ruido.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length / 6));
  return ruido;
}

/** Um estalo de palma. */
function palma(c: AudioContext, quando: number, vol: number) {
  const s = c.createBufferSource();
  s.buffer = bufferDeRuido(c);
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 900 + Math.random() * 1600;
  f.Q.value = 0.8;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination);
  s.start(quando);
}

/** Palmas de uma plateia: muitas pessoas, cada uma no seu ritmo, sumindo no fim. */
export function tocarPalmas(segundos = 3, pessoas = 14) {
  const c = contexto();
  if (!c) return;
  const t0 = c.currentTime + 0.05;
  for (let p = 0; p < pessoas; p++) {
    const ritmo = 0.17 + Math.random() * 0.12;
    for (let t = Math.random() * ritmo; t < segundos; t += ritmo * (0.9 + Math.random() * 0.2)) {
      const fade = t > segundos * 0.6 ? 1 - (t - segundos * 0.6) / (segundos * 0.4) : 1;
      palma(c, t0 + t, 0.35 * fade * (0.6 + Math.random() * 0.4));
    }
  }
}

/** Fanfarra curta (dó-mi-sol-dó) e, em seguida, as palmas. */
export function tocarComemoracao() {
  const c = contexto();
  if (!c) return;
  const t = c.currentTime + 0.05;
  const notas = [523.25, 659.25, 783.99];
  notas.forEach((f, i) => nota(c, f, t + i * 0.11, 0.25));
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => nota(c, f, t + 0.36, 0.9, 0.12));
  setTimeout(() => tocarPalmas(3.2, 16), 350);
}

/** Um "plim" curto, para o aviso de venda de outra pessoa. */
export function tocarPlim() {
  const c = contexto();
  if (!c) return;
  const t = c.currentTime + 0.05;
  nota(c, 987.77, t, 0.35, 0.15);
  nota(c, 1318.5, t + 0.12, 0.6, 0.12);
}
