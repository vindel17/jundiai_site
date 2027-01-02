import { z } from "zod";
import { variacoes } from "./planejamento";

const sku = z.string().max(45).refine(k => variacoes.some(v => v.sku === k));
const ref = z.uuid();
const motivo = z.string().trim().min(3).max(160);
const prevista = z.iso.date();
const inteiro = z.string().regex(/^\d{1,7}$/).transform(Number).pipe(z.int().min(0).max(1000000));
const versao = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.int().nonnegative());
const qtd = inteiro.pipe(z.int().positive());
const local = z.enum(["fora", "loja"]);
const conferido = z.literal("sim");
const logico = z.enum(["true", "false"]).transform(v => v === "true");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const ritmo = z.union([z.literal("").transform(() => null),
  z.string().regex(/^\d{1,6}([,.]\d{1,2})?$/).transform(v => Number(v.replace(",", ".")))]);
const dia = z.enum(["1","2","3","4","5","6","7"]);
const entradas = z.discriminatedUnion("acao", [
  z.strictObject({ acao: z.literal("contar"), sku, versao, loja: inteiro, fora: inteiro, motivo }),
  z.strictObject({ acao: z.literal("politica"), sku, versao, minimo: inteiro, alvo: inteiro, seguranca: inteiro,
    prazo: qtd.pipe(z.int().max(180)), ritmo }).refine(d => d.alvo >= d.minimo),
  z.strictObject({ acao: z.literal("suspender"), sku, motivo }),
  z.strictObject({ acao: z.enum(["bloquear","desbloquear"]), sku, qtd, local, motivo }),
  z.strictObject({ acao: z.literal("troca"), sku, novo: sku, qtd, local, motivo, conferido })
    .refine(d => d.novo !== d.sku && d.novo.split(":")[0] === d.sku.split(":")[0]),
  z.strictObject({ acao: z.enum(["enviar", "produzir"]), sku, qtd, prevista }),
  z.strictObject({ acao: z.literal("receber"), ref, qtd, conferido }),
  z.strictObject({ acao: z.literal("devolver_remessa"), ref, qtd, motivo, conferido }),
  z.strictObject({ acao: z.literal("recolher"), sku, qtd, motivo, conferido }),
  z.strictObject({ acao: z.literal("receber_lote"), ref, qtd, conferido }),
  z.strictObject({ acao: z.literal("alterar_lote"), ref, prevista, motivo,
    etapa: z.enum(["corte","costura","acabamento","expedicao","cancelada"]) }),
  z.strictObject({ acao: z.literal("estornar_pdv"), ref, conferido, motivo }),
  z.strictObject({ acao: z.literal("habilitar_pdv"), ativo: logico, conferido }),
  z.strictObject({ acao: z.literal("fila"), ativa: logico, conferido }),
  z.strictObject({ acao: z.literal("expediente"), de: prevista, ate: prevista, abre: hora, fecha: hora,
    dias: z.array(dia).min(1).max(7) }).refine(d => d.de <= d.ate && d.abre < d.fecha),
  z.strictObject({ acao: z.literal("fechar_dia"), de: prevista, conferido }),
]);

export function validarMovimento(id: string, formulario: FormData) {
  if (!ref.safeParse(id).success) return null;
  const dados: Record<string, unknown> = Object.fromEntries(formulario.entries());
  if (dados.acao === "expediente") dados.dias = formulario.getAll("dias");
  const lido = entradas.safeParse(dados);
  if (!lido.success) return null;
  if (lido.data.acao === "fechar_dia") return {
    acao: "expediente" as const, de: lido.data.de, ate: lido.data.de,
    abre: "00:00", fecha: "00:01", fechado: "sim", dias: [],
  };
  return lido.data;
}
