import { z } from "zod";
import { cep } from "@/lib/superfrete/cotacao";

const linha = z.string().trim().regex(/^[^\r\n\t]*$/);
const texto = linha.min(2).max(100);

export const enderecoEntrega = z.object({
  destinatario: texto,
  cep,
  logradouro: linha.min(2).max(150),
  numero: linha.min(1).max(15),
  complemento: linha.max(100).optional(),
  bairro: texto,
  cidade: texto,
  uf: z.string().trim().toUpperCase().pipe(z.enum([
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
    "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
  ])),
});

export type Endereco = z.output<typeof enderecoEntrega>;
export function descreverEndereco(e: Endereco) {
  return [e.destinatario, e.logradouro + ", " + e.numero, e.complemento,
    e.bairro, e.cidade + " / " + e.uf, e.cep].filter(Boolean).join(" · ");
}
