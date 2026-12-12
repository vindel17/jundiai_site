import { z } from "zod";
import { paraE164 } from "@/lib/telefone";

export const documentos = {
  cnpj: "Comprovante de CNPJ",
  fachada: "Foto da fachada",
  espaco: "Foto do espaço de guarda",
} as const;
export type TipoDocumento = keyof typeof documentos;
export const estados = {
  rascunho: "Cadastro em andamento",
  cadastro: "Em análise",
  correcao: "Correção solicitada",
  espera: "Aguardando demanda na região",
  recusado: "Cadastro recusado",
  preparo: "Aprovado em preparação",
  ativo: "Ativo",
  pausado: "Pausado",
  saida: "Em encerramento",
  inativo: "Parceria encerrada",
} as const;
export type Parceiro = {
  id: string;
  dono: string;
  estado: keyof typeof estados;
  nome: string;
  bairro: string;
  endereco: string;
  horario: string;
  telefone: string;
  amostras: string;
  razao: string | null;
  responsavel: string | null;
  cnpj: string | null;
  email: string | null;
  cep: string | null;
  diario: number | null;
  capacidade: number | null;
  protocolo: string;
  motivo: string | null;
  corrigir: TipoDocumento | "dados" | null;
  pronto: boolean;
  coleta: boolean;
  pix: string | null;
  titular: string | null;
  aceite: string | null;
  atualizado: string;
};
export function destinoParceiro(estado?: Parceiro["estado"]) {
  if (!estado || estado === "rascunho" || estado === "correcao")
    return "cadastro";
  if (["ativo", "saida", "pausado", "preparo"].includes(estado))
    return "painel";
  return "acompanhamento";
}
export function cnpjValido(s: string) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(s) || /^(.)\1+$/.test(s)) return false;
  const digito = (n: number) => {
    const resto =
      Array.from(s.slice(0, n)).reduce(
        (t, c, i) => t + (c.charCodeAt(0) - 48) * (((n - i - 1) % 8) + 2),
        0,
      ) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(s[12]) && digito(13) === Number(s[13]);
}
const texto = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .regex(/^[^\t\r\n]+$/);
const ponto = z.object({ ponto: z.uuid() });
const numero = z.coerce.number().int().min(1).max(10000);
const contato = z
  .string()
  .transform((v) => paraE164(v)?.slice(1) ?? "")
  .pipe(z.string().regex(/^55\d{11}$/));
const capacidade = { diario: numero, capacidade: numero, horario: texto };
const limitesValidos = (x: { capacidade: number; diario: number }) =>
  x.capacidade >= x.diario;
export const jornada = {
  identificar: z.object({
    nome: texto,
    responsavel: texto,
    razao: texto,
    cnpj: z
      .string()
      .transform((x) => x.toUpperCase().replace(/[.\/\s-]/g, ""))
      .refine(cnpjValido, "Confira os dígitos do CNPJ."),
    email: z.union([z.email().max(180), z.literal("")]),
  }),
  local: ponto
    .extend({
      ...capacidade,
      cep: z
        .string()
        .transform((x) => x.replace(/[- ]/g, ""))
        .pipe(z.string().regex(/^\d{8}$/)),
      bairro: texto,
      endereco: texto,
    })
    .refine(limitesValidos, "O limite diário não pode superar o espaço total."),
  limites: ponto
    .extend(capacidade)
    .refine(limitesValidos, "O limite diário não pode superar o espaço total."),
  enviar: ponto.extend({ aceite: z.literal("sim") }),
  decidir: ponto
    .extend({
      decisao: z.enum(["preparo", "correcao", "espera", "recusado"]),
      motivo: z.string().trim().max(400),
      tipo: z.enum(["cnpj", "fachada", "espaco", "dados"]),
    })
    .refine(
      (x) => x.decisao === "preparo" || x.motivo.length >= 3,
      "Explique o motivo ao responsável.",
    ),
  revisao: ponto.extend({ motivo: texto }),
  preparar: ponto.extend({ amostras: texto, conferido: z.literal("sim") }),
  repasse: ponto.extend({ titular: texto, pix: texto }),
  publicar: ponto.extend({ confirmado: z.literal("sim") }),
  pausar: ponto,
  retomar: ponto,
  coleta: ponto,
  reabrir: ponto,
  atendente: ponto.extend({ telefone: contato, nome: texto }),
  revogar: ponto.extend({ telefone: contato }),
};
export function ganhos(pacotes: number, centavosIndicados: number) {
  return 400 * pacotes + Math.round(centavosIndicados * 0.05);
}
