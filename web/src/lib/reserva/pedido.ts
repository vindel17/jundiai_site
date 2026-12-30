import { calcTotalCents, type PedidoState } from "@/lib/pedido-state";
import { COMPRAS_VOUCHER, VALOR_KIT_FEMININO, VALOR_KIT_MASCULINO } from "@/lib/voucher/fatos";
import { freteDaFamilia } from "./entrega";
import { pecasDoKit, type KitGenero, type TamanhosKit } from "./kit";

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
    delivery: recebimento === "casa" ? "entrega" : recebimento === "loja" ? "loja" : "retirada",
    lines: pecasDoKit(kit).flatMap(({ chave, catalogoId, quantidade }) => {
      const tamanho = tamanhos[chave];
      return tamanho ? [{ itemId: catalogoId, tamanho, qty: quantidade }] : [];
    }),
  };
  const frete = freteDaFamilia(calcTotalCents(pedido.lines), recebimento === "casa");
  return { pedido, frete };
}
