import {
  createSupabaseAdminClient,
  adminConfigurado,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import type { Local, Saldos } from "./regras";
import { operacaoDisponivel, separacaoHabilitada } from "./liberacao";

export async function usuarioOpcional() {
  const {
    data: { user },
  } = await (await createSupabaseServerClient()).auth.getUser();
  return user;
}
export async function usuario(destino: string) {
  const user = await usuarioOpcional();
  if (!user) redirect("/entrar?proximo=" + encodeURIComponent(destino));
  return user;
}

// A mesma resposta, sem expor a fila ou o limite interno, para a vitrine e o WhatsApp.
export async function consultarSeparacaoLoja(): Promise<boolean | null> {
  if (!separacaoHabilitada()) return false;
  if (!adminConfigurado()) return null;
  const { data, error } = await createSupabaseAdminClient().rpc("separacao_loja_disponivel");
  return error || typeof data !== "boolean" ? null : data;
}

export async function rede(destino?: "familia") {
  const pontos: Local[] = [];
  const saldos: Saldos = {};
  const reservados: Saldos = {};
  const falha = { pontos, saldos, reservados, fila: false, porLocal: false, direto: false, erro: true, agora: Date.now() };
  // A equipe pode contar e corrigir o saldo sem publicá-lo no catálogo ou no bot.
  if (destino === "familia" && !operacaoDisponivel()) return { ...falha, erro: false };
  if (!adminConfigurado()) return falha;
  const db = createSupabaseAdminClient();
  if ((await db.rpc("expirar_estoque")).error) return falha;
  const [lista, estoque, config] = await Promise.all([
    db
      .from("ponto")
      .select("id,nome,bairro,endereco,horario,amostras")
      .eq("estado", "ativo")
      .order("bairro"),
    db.from("saldo_central").select("*"),
    db.from("config_estoque").select("*").single(),
  ]);
  if (lista.error || estoque.error || config.error) return falha;
  for (const r of estoque.data) {
    if (!r.suspenso && (!("contado_em" in r) || r.contado_em)) saldos[r.sku] = r.saldo;
    if (destino !== "familia") reservados[r.sku] = r.reservado;
  }
  // A família só recebe a quantidade livre agregada, jamais a divisão por local.
  return { pontos: lista.data, saldos, reservados,
    porLocal: destino !== "familia" && "pdv_ativo" in config.data,
    fila: !!config.data.fila_ativa && separacaoHabilitada(), direto: !!config.data.ativo, erro: false, agora: Date.now() };
}

// O PostgREST limita cada resposta. Um recorte alteraria o total das comissões.
export async function todasVendas<T>(
  pagina: (inicio: number, fim: number) => PromiseLike<{ data: T[] }>,
) {
  const vendas: T[] = [];
  for (;;) {
    const { data } = await pagina(vendas.length, vendas.length + 499);
    vendas.push(...data);
    if (data.length < 500) return vendas;
  }
}
