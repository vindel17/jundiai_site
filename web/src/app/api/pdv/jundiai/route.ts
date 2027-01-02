import { autenticarBalcao, comandoBalcao, dadosBalcao, modoBalcao, painelBalcao } from "@/lib/estoque/balcao";
import { registrarProcura } from "@/lib/estoque/registro";
import { criarLimitador } from "@/lib/limite-taxa";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const limite = criarLimitador({ max: 180, janelaMs: 60_000 });
const responder = (conteudo: unknown, status = 200) =>
  Response.json(conteudo, { status, headers: { "Cache-Control": "private, no-store" } });

async function lerPainel(pagina: number) {
  const { data, error } = await createSupabaseAdminClient().rpc("painel_balcao", { p_pagina: pagina });
  if (error) throw error;
  return painelBalcao.parse(data);
}

// Chamado exclusivamente pelo backend do Apontamento. Nunca aceitar um depósito,
// um canal ou um papel enviados pelo navegador e nunca propagar erros do banco.
export async function POST(req: Request) {
  if (!autenticarBalcao(req.headers.get("authorization")) || req.headers.has("origin"))
    return responder({ ok: false }, 401);
  if (Number(req.headers.get("content-length")) > 8192 || !req.headers.get("content-type")?.startsWith("application/json"))
    return responder({ ok: false }, 400);
  const validado = comandoBalcao.safeParse(await req.json().catch(() => null));
  if (!validado.success) return responder({ ok: false }, 400);
  const cmd = validado.data;
  const consulta = modoBalcao() === "consulta";
  // Antes de qualquer RPC ou métrica. Uma tentativa de retenção não é uma procura.
  if (consulta && cmd.acao !== "painel" && cmd.acao !== "procura")
    return responder({ ok: false }, 403);
  if (!limite.permitir("operador" in cmd ? cmd.operador : "painel")) return responder({ ok: false }, 429);
  try {
    if (cmd.acao === "painel") {
      const painel = await lerPainel(cmd.pagina);
      return responder(consulta ? {
        somenteConsulta: true, ativo: false, grade: painel.grade, vendas: [], remessas: [], mais: false,
      } : painel);
    }
    if (cmd.acao === "procura" || cmd.acao === "reter") {
      const leitura = await lerPainel(1).catch(() => null);
      const saldos = leitura ? Object.fromEntries(leitura.grade.flatMap(l =>
        l.livre === null ? [] : [[l.sku, l.livre]])) : null;
      const gravou = await registrarProcura("pdv", "balcao/" + cmd.id, cmd.itens, saldos);
      if (cmd.acao === "procura") return responder({ ok: gravou }, gravou ? 200 : 503);
      if (!leitura?.ativo) return responder({ ok: false }, 409);
    }
    const { error } = await createSupabaseAdminClient().rpc("operar_balcao", {
      p_id: cmd.id, p_operador: cmd.operador, p_acao: cmd.acao, p_dados: dadosBalcao(cmd),
    });
    if (error) return responder({ ok: false }, ["P0001","23505","23514"].includes(error.code) ? 409 : 503);
    return responder({ ok: true });
  } catch {
    return responder({ ok: false }, 503);
  }
}
