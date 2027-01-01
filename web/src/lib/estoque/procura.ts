import { z } from "zod";
import { getCatalogItem, TAMANHOS } from "@/data/catalogo";
import type { PedidoLine } from "@/lib/pedido-state";
import { QTD_MAX } from "@/lib/pedido-rascunho";

export const canais = ["site", "whatsapp", "pdv"] as const;
export type Canal = typeof canais[number];
export const busca = z.strictObject({
  itemId: z.string().max(40).refine(id => !!getCatalogItem(id)),
  tamanho: z.enum(TAMANHOS),
  qty: z.number().int().min(1).max(QTD_MAX),
});
export const consultas = z.array(busca).min(1).max(6)
  .refine(itens => new Set(itens.map(i => i.itemId + ":" + i.tamanho)).size === itens.length);

export type Sinal = { sku: string; qtd: number; falta: number | null };
export type Procura = Sinal & { dia: string; pessoa: string; canal: Canal };
export type TotalProcura = {
  sku: string; consultas: number; pecas: number; faltaram: number;
  zerado: number; parcial: number; desconhecido: number;
};

export function diaSP(agora = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(agora);
}

export function sinais(itens: readonly PedidoLine[], saldos: Record<string, number> | null): Sinal[] {
  return itens.map(({ itemId, tamanho, qty }) => {
    const sku = itemId + ":" + tamanho;
    const livre = saldos?.[sku];
    return { sku, qtd: qty, falta: livre === undefined ? null : Math.max(0, qty - livre) };
  });
}

// O formato inclui só a classificação de falta. Jamais envia o saldo da central ao cliente.
export function nomeDaProcura(p: Procura) {
  return [p.pessoa, p.canal, p.sku.replace(":", "_"), p.qtd, p.falta ?? "x"].join("_") + ".json";
}
export function lerProcura(dia: string, nome: string): Procura | null {
  const partes = /^([a-f0-9]{32})_(site|whatsapp|pdv)_([a-z-]+)_([A-Z0-9]+)_(\d{1,2})_(x|\d{1,2})\.json$/.exec(nome);
  if (!partes) return null;
  const [, pessoa, canal, itemId, tamanho, qtd, falta] = partes;
  if (!busca.safeParse({ itemId, tamanho, qty: Number(qtd) }).success ||
      (falta !== "x" && Number(falta) > Number(qtd))) return null;
  return { dia, pessoa, canal: canal as Canal, sku: itemId + ":" + tamanho,
    qtd: Number(qtd), falta: falta === "x" ? null : Number(falta) };
}

/** Uma intenção por dia e variação. Um clique em +, um reenvio e uma mudança de canal
 * identificada não viram novas famílias. A maior falta observada não some após a reposição. */
export function somarProcura(eventos: Procura[], canal?: Canal): TotalProcura[] {
  const unicos = new Map<string, Sinal & { zerou: boolean }>();
  for (const e of eventos) {
    if (canal && e.canal !== canal) continue;
    const chave = [e.dia, e.pessoa, e.sku].join("/");
    const anterior = unicos.get(chave);
    const falta = Math.max(anterior?.falta ?? -1, e.falta ?? -1);
    unicos.set(chave, { sku: e.sku, zerou: !!anterior?.zerou || e.falta === e.qtd, qtd: Math.max(anterior?.qtd ?? 0, e.qtd), falta: falta < 0 ? null : falta });
  }
  const totais = new Map<string, TotalProcura>();
  for (const { sku, qtd, falta, zerou } of unicos.values()) {
    const t = totais.get(sku) ?? { sku, consultas: 0, pecas: 0, faltaram: 0, zerado: 0, parcial: 0, desconhecido: 0 };
    t.consultas++;
    t.pecas += qtd;
    t.faltaram += falta ?? 0;
    if (falta === null) t.desconhecido++;
    else if (zerou) t.zerado++;
    else if (falta > 0) t.parcial++;
    totais.set(sku, t);
  }
  return [...totais.values()];
}
