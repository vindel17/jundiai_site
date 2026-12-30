import { z } from "zod";
import type { Linha } from "@/lib/pontos/regras";
import { TAMANHOS_KIT, pecasDoKit, type KitGenero } from "@/lib/reserva/kit";
import type { Recebimento } from "@/lib/reserva/pedido";

export const modalidades = z.enum(["loja", "casa", "ponto"]);
const tamanho = z.enum(TAMANHOS_KIT).nullable();
export const escolhas = z.object({
  tamanhos: z.object({ curta: tamanho, longa: tamanho, inferior: tamanho, calca: tamanho, blusa: tamanho }),
  canal: modalidades,
  ponto: z.uuid().nullable(),
});
export const revisaoSalva = escolhas.extend({ versao: z.number().int().min(0) });
export type RevisaoSalva = z.infer<typeof revisaoSalva>;
export type Escolhas = z.infer<typeof escolhas>;

export function correspondeAoKit(kit: KitGenero, revisao: Escolhas,
  pedido: { itens: Linha[]; canal: Recebimento; ponto?: string }) {
  if (pedido.canal !== revisao.canal || (pedido.ponto ?? null) !== revisao.ponto) return false;
  const pecas = pecasDoKit(kit).filter(p => revisao.tamanhos[p.chave]);
  return pecas.length === pedido.itens.length && pecas.every(p =>
    pedido.itens.some(i => i.sku === p.catalogoId + ":" + revisao.tamanhos[p.chave] && p.quantidade === i.qty)
  );
}

export type Janela = { id: string; inicio: string; fim: string };
export type Disponibilidade = { ativa: boolean; disponivel: boolean; janelas: Janela[] };
const zona = "America/Sao_Paulo";
const data = new Intl.DateTimeFormat("pt-BR", { timeZone: zona, day: "2-digit", month: "2-digit", year: "numeric" });
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: zona, hour: "2-digit", minute: "2-digit" });

export function diaLocal(instante: string | number) {
  return data.format(new Date(instante)).split("/").reverse().join("-");
}

export function horario(inicio: string, fim?: string | null) {
  const d = new Date(inicio);
  return data.format(d).slice(0, 5) + " · " + hora.format(d) + (fim ? " às " + hora.format(new Date(fim)) : "");
}

export const canais = { loja: "Loja", casa: "Em casa", ponto: "Ponto parceiro" } as const;
export const etapas = {
  aguarda: "Aguardando pagamento", fila: "Pagamento confirmado", separacao: "Em separação",
  pronto: "Pronto para retirar", expedicao: "Aguardando saída", transito: "A caminho",
  ocorrencia: "Em revisão pela equipe", entregue: "Entregue",
} as const;
export type Etapa = keyof typeof etapas;

export function progresso(etapa: Etapa, canal: Recebimento, retiradaLivre = false, pago = false) {
  if (canal === "loja" && retiradaLivre) {
    const passos = [
      { texto: "Separação" }, { texto: "Pagamento" }, { texto: "Retirada" }, { texto: "Entregue" },
    ];
    const atual = etapa === "entregue" ? 3 : etapa === "pronto" ? (pago ? 2 : 1) : 0;
    return { passos, atual };
  }
  const passos = [
    { texto: "Pagamento", fases: ["aguarda"] },
    { texto: "Separação", fases: ["fila", "separacao"] },
    ...(canal === "loja" ? [] : [{ texto: "Envio", fases: ["expedicao", "transito"] }]),
    ...(canal === "casa" ? [] : [{ texto: "Retirada", fases: ["pronto"] }]),
    { texto: "Entregue", fases: ["entregue"] },
  ];
  return { passos, atual: passos.findIndex(p => p.fases.includes(etapa)) };
}
