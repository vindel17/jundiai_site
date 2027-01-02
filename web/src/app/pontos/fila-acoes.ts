"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCatalogItem, TAMANHOS } from "@/data/catalogo";
import { procurarNaConta } from "@/lib/estoque/registro";
import { criarLimitador } from "@/lib/limite-taxa";
import { separacaoHabilitada } from "@/lib/pontos/liberacao";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const limite = criarLimitador({ max: 15, janelaMs: 60000 });
const sku = z.string().max(50).refine(k => {
  const [id, t, extra] = k.split(":");
  return !extra && !!getCatalogItem(id) && TAMANHOS.some(x => x === t) && k === id + ":" + t;
});
const numero = z.coerce.number().int().min(1).max(20);
const fila = z.uuid();
const comando = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("entrar"), sku, qtd: numero, parcial: z.literal("sim").optional(), aceito: z.literal("sim") }),
  z.object({ acao: z.literal("sair"), fila }),
  z.object({ acao: z.literal("retomar"), fila }),
  z.object({ acao: z.literal("prorrogar"), venda: z.uuid() }),
  z.object({ acao: z.literal("aceitar"), fila, oferta: z.uuid(), sku, qtd: numero,
    aluno: z.string().trim().min(1).max(120), escola: z.string().trim().min(2).max(150) }),
]);

export async function atualizarEspera(_: string, dados: FormData) {
  const parsed = comando.safeParse(Object.fromEntries(dados));
  if (!parsed.success) return "Confira a peça, a quantidade e os dados informados.";
  const c = parsed.data;
  if (c.acao !== "sair" && (!separacaoHabilitada() || !comprasAbertas())) return "A separação está pausada.";
  const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser();
  if (!user?.phone || !user.phone_confirmed_at) return "Entre com WhatsApp verificado.";
  if (!limite.permitir(user.id)) return "Aguarde um minuto para tentar novamente.";
  const payload: Record<string, unknown> = { ...c };
  if (c.acao === "entrar") {
    payload.parcial = c.parcial === "sim";
    await procurarNaConta(user.phone, [{ sku: c.sku, qty: c.qtd }]);
  }
  if (c.acao === "aceitar") {
    const [id, tamanho] = c.sku.split(":");
    const p = getCatalogItem(id)!;
    payload.item = { sku: c.sku, nome: p.name, tamanho, qty: c.qtd, preco: p.priceCents };
  }
  const { error } = await createSupabaseAdminClient().rpc("operar_fila_peca", {
    p_familia: user.id, p_telefone: user.phone.replace(/\D/g, ""), p_acao: c.acao, p_dados: payload,
  });
  if (error) return error.code === "P0001" ? error.message : "Atualize a página e confira sua solicitação.";
  revalidatePath("/conta/pedidos");
  revalidatePath("/pedido/resumo");
  return "ok";
}
