import { CATALOGO, TAMANHOS } from "@/data/catalogo";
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
  if (!PECAS.has(peca) || !tamanho) {
    return {
      situacao: "incompleta" as const,
      texto: "Falta a peça exata ou o tamanho. Se for camiseta, pergunte se é manga curta ou manga longa. Não diga que tem nem que não tem.",
    };
  }
  const { situacao, texto } = await consultarLista([{ itemId: peca, tamanho, qty: 1 }], false, telefone);
  return { situacao, texto };
}
