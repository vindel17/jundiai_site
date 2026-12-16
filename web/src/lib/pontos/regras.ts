import { jornada } from "./jornada";
import { z } from "zod";
import { getCatalogItem, TAMANHOS } from "@/data/catalogo";

const id = z.uuid();
const ponto = z.object({ ponto: id });
const venda = ponto.extend({ venda: id });
const pagamento = z.object({ venda: id, ponto: id.optional() });
const campo = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .regex(/^[^\r\n\t]+$/);
const codigo = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-F0-9]{10}$/);
const item = z.object({
  itemId: z.string().refine((x) => !!getCatalogItem(x)),
  tamanho: z.enum(TAMANHOS),
});
const estoque = item.transform((x) => ({
  ...x,
  sku: x.itemId + ":" + x.tamanho,
  peca: getCatalogItem(x.itemId)!.name,
}));
const itens = z
  .array(item.extend({ qty: z.number().int().min(1).max(20) }))
  .min(1)
  .max(42)
  .refine(
    (xs) =>
      new Set(xs.map((x) => x.itemId + ":" + x.tamanho)).size === xs.length,
  )
  .transform((xs) =>
    xs.map((x) => {
      const produto = getCatalogItem(x.itemId)!;
      return {
        sku: x.itemId + ":" + x.tamanho,
        nome: produto.name,
        tamanho: x.tamanho,
        qty: x.qty,
        preco: produto.priceCents,
      };
    }),
  );
const saldo = z.coerce.number().int().min(0).max(1000000);
export const operacoes = {
  ...jornada,
  ativar: ponto.extend({ amostras: campo.max(500) }),
  sair: ponto,
  encerrar: ponto,
  abrir_estoque: z.object({}),
  conferir: pagamento,
  finalizar_direto: z.object({ venda: id }),
  pedido: pagamento
    .extend({
      reservaId: id.optional(),
      canal: z.enum(["ponto", "loja", "casa"]).default("ponto"),
      aluno: campo.min(1),
      escola: campo,
      itens: z
        .string()
        .max(6000)
        .transform((str, ctx) => {
          try {
            return JSON.parse(str);
          } catch {
            ctx.addIssue({ code: "custom", message: "Carrinho inválido" });
            return z.NEVER;
          }
        })
        .pipe(itens),
    })
    .refine(x => (x.canal === "ponto") === !!x.ponto, "Confira a forma de recebimento.")
    .transform((x) => ({
      ...x,
      total: x.itens.reduce((a, i) => a + i.qty * i.preco, 0),
    })),
  pagar: pagamento.extend({ quantidade: z.coerce.number().int().min(1).max(100) }),
  cancelar: pagamento,
  desistir: venda,
  concluir: venda,
  trocar: venda.extend({ descricao: campo }),
  entrada: ponto.extend({ etiqueta: id }),
  entregar: venda.extend({ codigo }),
  receberTroca: venda.extend({ codigo }),
  aviso: estoque,
  estoque: item
    .extend({ quantidade: saldo, anterior: saldo })
    .transform((x) => ({ ...x, sku: x.itemId + ":" + x.tamanho })),
  reenviar: z.object({}),
};
export type Acao = keyof typeof operacoes;
export type Local = {
  id: string;
  nome: string;
  bairro: string;
  endereco: string;
  horario: string;
  amostras: string;
};
export type Saldos = Record<string, number>;
export type Linha = z.output<typeof itens>[number];
export const situacoes = {
  pagamento: "Aguardando pagamento",
  rota: "Em separação ou a caminho",
  disponivel: "Pronto para retirar",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
