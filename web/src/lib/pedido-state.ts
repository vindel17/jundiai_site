/** Cálculo, validação e mensagem do pedido. A persistência fica em pedido-rascunho.ts. */

import { CATALOGO, formatBRL, getCatalogItem, type Tamanho } from "@/data/catalogo";
import { codigoDaLista } from "./lista-pecas";

export type DeliveryOption = "entrega" | "retirada" | "loja";

export type PedidoLine = {
  itemId: string;
  qty: number;
  tamanho: Tamanho;
  /** Tamanho sem previsão: entra na fila de aviso e não soma no total */
  aguardando?: boolean;
};

export type PedidoState = {
  alunoNome: string;
  escola: string;
  lines: PedidoLine[];
  delivery: DeliveryOption;
};

export function calcTotalCents(lines: PedidoLine[]): number {
  return lines.reduce((sum, line) => {
    const item = getCatalogItem(line.itemId);
    if (!item || line.aguardando) return sum;
    return sum + item.priceCents * line.qty;
  }, 0);
}

const ordemCatalogo = new Map(CATALOGO.map((item, i) => [item.id, i]));

/** A família e o balcão conferem na mesma ordem, mesmo com listas de origens diferentes. */
export function splitLines(lines: PedidoLine[]) {
  const ordenadas = [...lines].sort((a, b) =>
    (ordemCatalogo.get(a.itemId) ?? CATALOGO.length) - (ordemCatalogo.get(b.itemId) ?? CATALOGO.length),
  );
  return {
    comprando: ordenadas.filter((line) => !line.aguardando),
    aguardando: ordenadas.filter((line) => line.aguardando),
  };
}

/** Valida só o carrinho (peças e tamanhos). Nome/escola entram no fechamento. */
export function validateCarrinho(state: PedidoState): string | null {
  if (state.lines.length === 0) return "Selecione pelo menos uma peça.";
  for (const line of state.lines) {
    if (!line.tamanho) return "Escolha o tamanho de cada peça marcada.";
    if (line.qty < 1) return "Quantidade inválida.";
    if (!getCatalogItem(line.itemId)) return "Item inválido no pedido.";
  }
  return null;
}

/** Valida o que falta para fechar: aluno + escola + carrinho. */
export function validatePedido(state: PedidoState): string | null {
  if (!state.alunoNome.trim()) return "Informe o nome do aluno.";
  if (!state.escola.trim()) return "Selecione a escola.";
  return validateCarrinho(state);
}

function describeLine(line: PedidoLine): string {
  const item = getCatalogItem(line.itemId);
  const name = item?.name ?? line.itemId;
  const base = `• ${name} — tam. ${line.tamanho} × ${line.qty}`;
  return !item || line.aguardando ? base : `${base} (${formatBRL(item.priceCents * line.qty)})`;
}

export function buildWhatsAppPedidoMessage(state: PedidoState, frete = 0): string {
  const { comprando, aguardando } = splitLines(state.lines);
  const delivery =
    state.delivery === "entrega" ? "Entrega em casa" : state.delivery === "loja" ? "Retirada na loja" : "Retirada combinada";
  // O link wa.me pode ficar no histórico do navegador. O código só guarda as peças.
  const codigo = codigoDaLista(state.lines);
  const parts = [
    "Olá! Quero conferir a disponibilidade da minha lista do Uniforme Jundiaí.",
    ...(codigo ? [`Lista: ${codigo}`] : []),
    `Recebimento: ${delivery}`,
  ];

  if (comprando.length > 0) {
    parts.push(
      "",
      "Itens:",
      comprando.map(describeLine).join("\n"),
      ...(frete ? [`Peças: ${formatBRL(calcTotalCents(comprando))}`, `Frete: ${formatBRL(frete)} por Pix`] : []),
      `Total: ${formatBRL(calcTotalCents(comprando) + frete)}`,
    );
  }

  if (aguardando.length > 0) {
    parts.push(
      "",
      "Quero ser avisado quando chegar:",
      aguardando.map(describeLine).join("\n"),
    );
  }

  return parts.join("\n");
}
