import { getCatalogItem } from "@/data/catalogo";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { enviarTemplate } from "@/lib/whatsapp/enviar";
import type { StatusEntrega } from "@/lib/whatsapp/tipos";
import { separacaoHabilitada } from "@/lib/pontos/liberacao";
import { comprasAbertas } from "@/lib/reserva/pedido";

export function avisosDeFilaAtivos() {
  return separacaoHabilitada() && process.env.PONTOS_FILA_ATIVA === "1" &&
    process.env.REPOSICAO_AVISOS === "1" && !!process.env.WHATSAPP_OFERTA_TEMPLATE?.trim() &&
    !!process.env.WHATSAPP_LEMBRETE_TEMPLATE?.trim() && !!process.env.WHATSAPP_SACOLA_TEMPLATE?.trim();
}

export async function registrarEntregaEstoque(evento: StatusEntrega) {
  if (!evento.numeroId || evento.numeroId !== process.env.WHATSAPP_PHONE_NUMBER_ID) return;
  const alvo = /^uj-estoque\/(oferta|sacola|lembrete)\/([0-9a-f-]{36})$/.exec(evento.referencia);
  if (!alvo) return;
  await createSupabaseAdminClient().rpc("retorno_aviso_estoque", {
    p_tipo: alvo[1], p_id: alvo[2], p_status: evento.status,
  }).throwOnError();
}

type Aviso = { id: string; telefone: string; tipo: "oferta" | "lembrete"; sku: string | null; qtd: number; ate: string };
export async function processarReposicao() {
  if (!separacaoHabilitada() || !comprasAbertas()) return true;
  const db = createSupabaseAdminClient();
  if (!avisosDeFilaAtivos()) {
    const { error } = await db.rpc("atualizar_reposicao");
    return !error || error.code === "PGRST202";
  }
  const { data, error } = await db.rpc("avisos_de_reposicao");
  if (error) return false;
  const resultados = await Promise.allSettled((data as Aviso[]).map(async a => {
    const [id, tamanho] = (a.sku ?? "").split(":");
    const oferta = a.tipo === "oferta";
    const nome = getCatalogItem(id)?.name;
    const modelo = oferta ? process.env.WHATSAPP_OFERTA_TEMPLATE : process.env.WHATSAPP_LEMBRETE_TEMPLATE;
    if (!modelo || (oferta && !nome)) throw Error("Modelo ou peça pendente");
    const data = new Date(a.ate).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo",
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    // A entrega da oferta pode estender a janela. O prazo corrente sempre consta no pedido.
    const params = oferta ? [String(a.qtd), nome!, tamanho, data] : [a.id.slice(0,8), data];
    await enviarTemplate(a.telefone, modelo, params, {
      referencia: "uj-estoque/" + a.tipo + "/" + a.id, signal: AbortSignal.timeout(8000),
    });
    await db.rpc("retorno_aviso_estoque", { p_tipo: a.tipo, p_id: a.id, p_status: "sent" }).throwOnError();
  }));
  return resultados.every(r => r.status === "fulfilled");
}
