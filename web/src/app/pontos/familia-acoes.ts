"use server";

import { z } from "zod";
import { refresh } from "next/cache";
import { criarLimitador } from "@/lib/limite-taxa";
import { consultarSeparacaoLoja, usuarioOpcional } from "@/lib/pontos/dados";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { operacaoDisponivel, separacaoHabilitada } from "@/lib/pontos/liberacao";
import { modalidades, revisaoSalva, type Disponibilidade } from "@/lib/operacao/familia";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const limite = criarLimitador({ max: 60, janelaMs: 60000 });

async function familia() {
  const user = await usuarioOpcional();
  if (!user?.phone_confirmed_at || !user.phone || !limite.permitir(user.id)) return null;
  return { id: user.id, telefone: user.phone.replace(/\D/g, "") };
}

export async function consultarGuarda(): Promise<boolean | null> {
  if (!separacaoHabilitada()) return false;
  if (!comprasAbertas() || !(await familia())) return null;
  return consultarSeparacaoLoja();
}

const salvar = revisaoSalva.extend({ id: z.uuid() }).refine(x => !x.ponto || x.canal === "ponto");
export async function salvarKit(valor: unknown): Promise<{ versao: number } | { erro: string }> {
  if (!operacaoDisponivel()) return { erro: "Guarde o código da lista para consultar suas escolhas." };
  const x = salvar.safeParse(valor);
  if (!x.success) return { erro: "Confira as peças e o local escolhido." };
  const user = await familia();
  if (!user) return { erro: "Confira seu acesso e tente salvar novamente em instantes." };
  const r = x.data;
  const { data, error } = await createSupabaseAdminClient().rpc("salvar_revisao_kit", {
    p_id: r.id, p_familia: user.id, p_fone: user.telefone, p_versao: r.versao,
    p_tamanhos: r.tamanhos, p_canal: r.canal, p_ponto: r.ponto,
  });
  if (error || typeof data !== "number") return {
    erro: error?.code === "P0001" ? error.message : "Não conseguimos salvar agora. Tente novamente antes de sair.",
  };
  return { versao: data };
}

const destino = z.object({ canal: modalidades, ponto: z.uuid().nullable() })
  .refine(d => (d.canal === "ponto") === !!d.ponto);
export async function consultarAgenda(valor: unknown): Promise<Disponibilidade | null> {
  if (!operacaoDisponivel()) return null;
  const x = destino.safeParse(valor);
  if (!x.success || !(await familia())) return null;
  const db = createSupabaseAdminClient();
  if ((await db.rpc("expirar_estoque")).error) return null;
  const { data, error } = await db.rpc("opcoes_operacao", { p_canal: x.data.canal, p_ponto: x.data.ponto });
  return error ? null : data;
}

const troca = z.object({ venda: z.uuid(), anterior: z.uuid().nullable(), janela: z.uuid() });
export async function remarcar(valor: unknown): Promise<string> {
  if (!operacaoDisponivel()) return "Alteração de agendamento indisponível.";
  const x = troca.safeParse(valor);
  const user = await familia();
  if (!x.success || !user) return "Confira seu acesso e a janela escolhida.";
  const { error } = await createSupabaseAdminClient().rpc("remarcar_retirada", {
    p_familia: user.id, p_venda: x.data.venda, p_anterior: x.data.anterior, p_janela: x.data.janela,
  });
  if (error) return error.code === "P0001" ? error.message : "Não foi possível remarcar. Atualize os horários.";
  refresh();
  return "ok";
}
