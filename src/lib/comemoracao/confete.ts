/*
 * Confete em tela cheia, num canvas temporário (sem biblioteca). Só no browser.
 */
const CORES = ["#05104c", "#f5b700", "#22c55e", "#ef4444", "#3b82f6", "#a855f7", "#ff8a00"];

type Papel = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  cor: string;
};

/** Solta confete de baixo para cima nos dois cantos (ou só no topo, se `leve`). */
export function soltarConfete({ leve = false }: { leve?: boolean } = {}) {
  if (typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9999";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);
  const g = canvas.getContext("2d");
  if (!g) return canvas.remove();
  g.scale(dpr, dpr);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const papeis: Papel[] = [];
  const novo = (x: number, y: number, ang: number, vel: number): Papel => ({
    x,
    y,
    vx: Math.cos(ang) * vel,
    vy: Math.sin(ang) * vel,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    cor: CORES[Math.floor(Math.random() * CORES.length)],
  });
  if (leve) {
    for (let i = 0; i < 90; i++)
      papeis.push(novo(Math.random() * W, -20, Math.PI / 2, 2 + Math.random() * 3));
  } else {
    for (let i = 0; i < 160; i++) {
      papeis.push(novo(0, H, -Math.PI / 3 - Math.random() * 0.5, 12 + Math.random() * 10));
      papeis.push(novo(W, H, (-2 * Math.PI) / 3 + Math.random() * 0.5, 12 + Math.random() * 10));
    }
  }
  const inicio = performance.now();
  const duracao = leve ? 3500 : 5000;
  const quadro = (agora: number) => {
    const t = agora - inicio;
    g.clearRect(0, 0, W, H);
    for (const p of papeis) {
      p.vy += 0.25;
      p.vx *= 0.99;
      p.vy *= 0.99;
      p.x += p.vx + Math.sin((agora + p.w * 100) / 300) * 0.6;
      p.y += p.vy;
      p.rot += p.vr;
      g.save();
      g.globalAlpha = t > duracao - 800 ? Math.max(0, (duracao - t) / 800) : 1;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.cor;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)));
      g.restore();
    }
    if (t < duracao) requestAnimationFrame(quadro);
    else canvas.remove();
  };
  requestAnimationFrame(quadro);
}
