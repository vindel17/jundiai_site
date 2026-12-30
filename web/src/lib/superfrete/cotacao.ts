import { z } from "zod";

export const kitProvisorio = { peso: 2, comprimento: 35, largura: 25, altura: 12 };
export const cep = z.string().trim().regex(/^\d{5}-?\d{3}$/)
  .transform((s) => s.replace("-", "")).refine((s) => s !== "00000000");

const medida = z.string().trim().regex(/^\d{1,3}([.,]\d{1,3})?$/)
  .transform((s) => Number(s.replace(",", ".")));
const lado = medida.pipe(z.number().min(1).max(100));
export const pacote = z.object({
  peso: medida.pipe(z.number().positive().max(30)),
  comprimento: lado,
  largura: lado,
  altura: lado,
});
export type Pacote = z.output<typeof pacote>;

const servicos = {
  1: "PAC", 2: "SEDEX", 3: "Jadlog", 17: "Mini Envios", 31: "Loggi", 33: "J&T",
} as const;
export const codigos = Object.keys(servicos).join(",");
export type Opcao = {
  id: number;
  nome: string;
  centavos: number;
  dias: number | null;
};

const dias = z.number().int().nonnegative();
const resposta = z.object({
  id: z.number().int(),
  price: z.number().positive().max(1_000_000),
  currency: z.literal("R$").optional(),
  has_error: z.literal(false).optional(),
  error: z.null().optional(),
  delivery_time: dias.nullish(),
  delivery_range: z.object({ min: dias.optional(), max: dias.optional() }).nullish(),
});

export function sedexPrioritario(opcao: Opcao) {
  return opcao.id === 2 && opcao.dias !== null && opcao.dias <= 1;
}

/** A lista já vem com o SEDEX elegível primeiro e os demais por preço. */
export function sugerir(opcoes: Opcao[]) {
  return opcoes.find((o) => o.dias !== null && o.dias <= 3);
}

export function lerOpcoes(linhas: unknown[]) {
  const opcoes: Opcao[] = [];
  for (const linha of linhas) {
    const r = resposta.safeParse(linha);
    if (!r.success) continue;
    const { id, price, delivery_range: faixa, delivery_time: prazo } = r.data;
    if (!Object.hasOwn(servicos, id) || opcoes.some((o) => o.id === id)) continue;
    if (faixa?.min != null && faixa.min > (faixa.max ?? prazo ?? Infinity)) continue;
    const centavos = Math.round(price * 100);
    if (!centavos) continue;
    const maximo = faixa?.max ?? prazo ?? null;
    opcoes.push({
      id,
      nome: servicos[id as keyof typeof servicos],
      centavos,
      dias: maximo === null ? null : Math.max(maximo, prazo ?? 0),
    });
  }
  return opcoes.sort((a, b) =>
    Number(sedexPrioritario(b)) - Number(sedexPrioritario(a)) ||
    a.centavos - b.centavos || a.id - b.id,
  );
}

export function prazo(valor: number | null) {
  if (valor === null) return "Prazo não informado";
  if (valor === 0) return "No mesmo dia";
  return valor === 1 ? "Até 1 dia útil" : "Até " + valor + " dias úteis";
}
