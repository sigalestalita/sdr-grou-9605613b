/**
 * Limite de cada mensagem enviada ao assistente. Uma resposta longa do
 * próprio assistente (relatório, lista) passava de 8000 caracteres e, como a
 * conversa inteira volta a cada pergunta, toda pergunta seguinte falhava
 * com "String must contain at most 8000 character(s)" (Marcela, 14/12/2026).
 * Agora a mensagem longa é cortada com um aviso em vez de travar o chat.
 */
export const LIMITE_MENSAGEM = 8000;
const AVISO = "\n\n[…mensagem cortada por ser longa demais]";

export function cortarMensagem(texto: string, limite = LIMITE_MENSAGEM): string {
  if (texto.length <= limite) return texto;
  return texto.slice(0, limite - AVISO.length) + AVISO;
}
