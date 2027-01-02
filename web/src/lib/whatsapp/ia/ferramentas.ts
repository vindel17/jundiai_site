import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { QTD_MAX } from "@/lib/pedido-rascunho";
import { consultarLista } from "../estoque";

const PECAS = new Set(CATALOGO.map((item) => item.id));

export const ESQUEMA_FERRAMENTAS = [
  {
    name: "consultar_disponibilidade",
    description:
      "Consulta a situação de uma peça e um tamanho. Use só com a peça específica e o tamanho. Não use para camiseta sem saber se é manga curta ou manga longa.",
    input_schema: {
      type: "object",
      properties: {
        peca: { type: "string", enum: [...PECAS] },
        tamanho: { type: "string", enum: [...TAMANHOS] },
        quantidade: { type: "integer", minimum: 1, maximum: QTD_MAX,
          description: "Unidades solicitadas desta peça e tamanho. Omita quando não informado." },
      },
      required: ["peca", "tamanho"],
    },
  },
  {
    name: "chamar_equipe",
    description:
      "Chama alguém da equipe da loja para continuar esta conversa. Use quando a resposta não estiver nas regras, nos fatos oficiais ou na base da loja, ou quando a pessoa pedir para falar com alguém.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string" },
      },
      required: ["motivo"],
    },
  },
];

/** A resposta de estoque é redigida pelo sistema a partir da mesma leitura da vitrine. */
export async function consultarDisponibilidade(entrada: Record<string, unknown>, telefone?: string) {
  const peca = typeof entrada.peca === "string" ? entrada.peca : "";
  const tamanho = TAMANHOS.find(t => t === entrada.tamanho);
  const qty = entrada.quantidade === undefined ? 1 : entrada.quantidade;
  if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > QTD_MAX)
    return { situacao: "incompleta" as const, texto: "Confirme a quantidade de 1 a " + QTD_MAX + " unidades." };
  if (!PECAS.has(peca) || !tamanho) {
    return {
      situacao: "incompleta" as const,
      texto: "Falta a peça exata ou o tamanho. Se for camiseta, pergunte se é manga curta ou manga longa. Não diga que tem nem que não tem.",
    };
  }
  const { situacao, texto } = await consultarLista([{ itemId: peca, tamanho, qty }], false, telefone);
  return { situacao, texto };
}
