import type { PedidoState } from "@/lib/pedido-state";
import { COMPRAS_VOUCHER, VALOR_KIT_FEMININO, VALOR_KIT_MASCULINO } from "@/lib/voucher/fatos";
import { FRETE_KIT_INCOMPLETO_CENTAVOS } from "./entrega";
import { kitCompleto, pecasDoKit, type KitGenero, type TamanhosKit } from "./kit";

export type Recebimento = "casa" | "loja" | "ponto";

export function creditoDoKit(kit: KitGenero) {
  return kit === "feminino" ? VALOR_KIT_FEMININO : VALOR_KIT_MASCULINO;
}

export function comprasAbertas(agora = new Date()) {
  return agora.getTime() >= Date.parse(COMPRAS_VOUCHER + "T00:00:00-03:00");
}

export function pedidoDaReserva(
  aluno: string,
  escola: string,
  kit: KitGenero,
  tamanhos: TamanhosKit,
  recebimento: Recebimento,
) {
  const pedido: PedidoState = {
    alunoNome: aluno,
    escola,
    delivery: recebimento === "casa" ? "entrega" : "retirada",
    lines: pecasDoKit(kit).flatMap(({ chave, catalogoId, quantidade }) => {
      const tamanho = tamanhos[chave];
      return tamanho ? [{ itemId: catalogoId, tamanho, qty: quantidade }] : [];
    }),
  };
  const frete = recebimento === "casa" && !kitCompleto(tamanhos) && pedido.lines.length
    ? FRETE_KIT_INCOMPLETO_CENTAVOS : 0;
  return { pedido, frete };
}
