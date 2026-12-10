/*
 * Som da comemoração: gravação de um time comemorando e batendo palmas
 * (public/sons). Duas versões, sorteadas a cada venda. Só no browser.
 */
const SONS = ["/sons/comemoracao-1.mp3", "/sons/comemoracao-2.mp3"];

function tocar(volume: number, ateSegundos?: number) {
  if (typeof window === "undefined") return;
  const a = new Audio(SONS[Math.floor(Math.random() * SONS.length)]);
  a.volume = volume;
  void a.play().catch(() => undefined); // navegador sem interação ainda: fica só o visual
  if (ateSegundos) {
    // Corta suave no tempo pedido.
    setTimeout(() => {
      const passo = setInterval(() => {
        a.volume = Math.max(0, a.volume - volume / 10);
        if (a.volume <= 0.01) {
          a.pause();
          clearInterval(passo);
        }
      }, 50);
    }, ateSegundos * 1000);
  }
}

/** A minha venda: o time comemorando, inteiro. */
export function tocarComemoracao() {
  tocar(0.9);
}

/** Venda de outra pessoa: o mesmo som, mais baixo. */
export function tocarComemoracaoDoTime() {
  tocar(0.45);
}

/** Alguém aplaudiu a minha venda: um trecho curto das palmas. */
export function tocarPalmas() {
  tocar(0.5, 1.8);
}
