"use server";

import { revalidatePath } from "next/cache";
import { acessoEquipe } from "../acesso";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { criarLimitador } from "@/lib/limite-taxa";
import { modoBalcao } from "@/lib/estoque/balcao";
import { validarMovimento } from "@/lib/estoque/comandos";
import { avisosDeFilaAtivos } from "@/lib/estoque/avisos";
import { destaques, focos, priorizar, type Foco } from "@/lib/estoque/analise";
import { planejar } from "@/lib/estoque/planejamento";
import { carregarGestao } from "./dados";

const rota = "/equipe/estoque";
const limite = criarLimitador({ max: 6, janelaMs: 60000 });
const erro = (mensagem: string, repetir = false) => ({ ok: false, mensagem, repetir });

export async function movimentar(id: string, dados: FormData) {
  const acesso = await acessoEquipe(rota);
  if (acesso.tipo !== "ok" || !acesso.perfis.includes("admin")) return erro("Apenas a administração pode registrar movimentos.");
  const comando = validarMovimento(id, dados);
  if (!comando) return erro("Confira os campos. O alvo deve ser igual ou maior que o mínimo e a contagem precisa ser inteira.");
  const { acao, ...payload } = comando;
  if (comando.acao === "habilitar_pdv" && comando.ativo && modoBalcao() !== "completo")
    return erro("Conclua a configuração do PDV antes de habilitar o caixa.");
  if (comando.acao === "fila" && comando.ativa && !avisosDeFilaAtivos())
    return erro("A separação e os avisos da fila ainda não estão liberados.");
  const db = createSupabaseAdminClient();
  const args = { p_autor: acesso.uid, p_id: id, p_dados: payload };
  const { error } = acao === "expediente" || acao === "fila"
    ? await db.rpc("configurar_reposicao", args)
    : await db.rpc("gerir_estoque", { ...args, p_acao: acao });
  if (error) {
    if (error.code === "P0001") return erro(error.message);
    if (error.code === "PGRST202") return erro("Instale as migrações de estoque antes de registrar.");
    return erro("Sem confirmação do banco. Confira o histórico ou repita a mesma operação.", true);
  }
  revalidatePath(rota);
  revalidatePath("/equipe/pontos");
  return { ok: true, repetir: false, mensagem: acao === "contar"
    ? "Contagem registrada. Confira se há divergência antes de liberar as peças." : "Registro confirmado." };
}

export async function analisar(foco: Foco) {
  const acesso = await acessoEquipe(rota);
  if (acesso.tipo !== "ok" || !acesso.perfis.includes("admin") || !focos.includes(foco)) return null;
  if (!limite.permitir(acesso.uid)) return null;
  const { gestao, procura } = await carregarGestao();
  if (!gestao && !procura) return null;
  const linhas = gestao ? planejar(gestao, procura) : [];
  return { ...await priorizar(destaques(linhas, procura, foco), foco), agora: gestao?.agora ?? new Date().toISOString(),
    semSaldos: !gestao, semProcura: !procura };
}
