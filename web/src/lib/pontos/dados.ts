import {
  createSupabaseAdminClient,
  adminConfigurado,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import type { Local, Saldos } from "./regras";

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
export async function rede() {
  const pontos: Local[] = [];
  const saldos: Saldos = {};
  if (!adminConfigurado()) return { pontos, saldos, erro: true };
  const db = createSupabaseAdminClient();
  const [lista, estoque] = await Promise.all([
    db
      .from("ponto")
      .select("id,nome,bairro,endereco,horario,amostras")
      .eq("estado", "ativo")
      .order("bairro"),
    db.from("saldo_central").select("sku,saldo"),
  ]);
  if (lista.error || estoque.error) return { pontos, saldos, erro: true };
  for (const r of estoque.data) saldos[r.sku] = r.saldo;
  return { pontos: lista.data, saldos, erro: false };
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
