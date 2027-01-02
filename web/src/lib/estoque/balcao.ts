import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CATALOGO, getCatalogItem, TAMANHOS } from "@/data/catalogo";
import { busca } from "./procura";

const grade = new Set(CATALOGO.flatMap(i => TAMANHOS.map(t => i.id + ":" + t)));
const sku = z.string().refine(k => grade.has(k));
const id = z.uuid();
const operador = z.string().regex(/^[1-9][0-9]{0,11}$/);
const chave = { id, operador };
const itens = z.array(busca).min(1).max(60)
  .refine(xs => new Set(xs.map(i => i.itemId + ":" + i.tamanho)).size === xs.length);
export const comandoBalcao = z.discriminatedUnion("acao", [
  z.strictObject({ acao: z.literal("painel"), pagina: z.number().int().min(1).max(10000) }),
  z.strictObject({ ...chave, acao: z.literal("procura"), itens }),
  z.strictObject({ ...chave, acao: z.literal("reter"), itens }),
  z.strictObject({ ...chave, acao: z.literal("receber"), ref: id, qtd: z.number().int().min(1).max(1000000) }),
  z.strictObject({ ...chave, acao: z.literal("confirmar"), ref: id, comprovante: z.string().trim().regex(/^[a-zA-Z0-9_-]{6,50}$/), conferido: z.literal("sim") }),
  z.strictObject({ ...chave, acao: z.literal("cancelar"), ref: id, semDebito: z.literal("sim") }),
]);
type Comando = z.infer<typeof comandoBalcao>;
export function dadosBalcao(comando: Exclude<Comando, { acao: "painel" | "procura" }>) {
  switch (comando.acao) {
    case "reter": return { itens: comando.itens.map(i => ({
      sku: i.itemId + ":" + i.tamanho, qty: i.qty, preco: getCatalogItem(i.itemId)!.priceCents,
    })) };
    case "confirmar": return { ref: comando.ref, comprovante: comando.comprovante, conferido: "sim" };
    case "cancelar": return { ref: comando.ref, semDebito: "sim" };
    case "receber": return { ref: comando.ref, qtd: comando.qtd };
  }
}

// A chave de consulta prevalece mesmo se uma chave antiga continuar configurada.
// Uma configuração incompleta também deve impedir a abertura do caixa.
function chaveBalcao() {
  return process.env.JUNDIAI_PDV_CONSULTA_TOKEN || process.env.JUNDIAI_PDV_TOKEN;
}

export type ModoBalcao = "desligado" | "consulta" | "completo";
export function modoBalcao(): ModoBalcao {
  if ((chaveBalcao()?.length ?? 0) < 32) return "desligado";
  return process.env.JUNDIAI_PDV_CONSULTA_TOKEN ? "consulta" : "completo";
}

export function autenticarBalcao(header: string | null, segredo = chaveBalcao()) {
  if (!segredo || segredo.length < 32 || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(segredo);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Projeção positiva em cada nível, mesmo se outra coluna for acrescentada na RPC.
const inteiro = z.number().int().nonnegative();
export const painelBalcao = z.object({
  ativo: z.boolean(),
  grade: z.array(z.object({ sku, livre: inteiro.nullable(), baixo: z.boolean() })).max(60),
  remessas: z.array(z.object({ id, sku, qtd: inteiro, prevista: z.iso.date() })),
  vendas: z.array(z.object({
    id, criado: z.iso.datetime({ offset: true }), confirmado: z.iso.datetime({ offset: true }).nullable(),
    estado: z.enum(["retida", "vendida", "cancelada", "estornada"]), total: inteiro,
    itens: z.array(z.object({ sku, qty: inteiro, preco: inteiro })),
  })).max(51),
}).transform(p => ({ ...p, mais: p.vendas.length > 50, vendas: p.vendas.slice(0, 50) }));
