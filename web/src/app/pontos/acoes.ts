"use server";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { listarReservasDoTelefone, reservasAtivas } from "@/lib/reserva/consultas";
import { pecasDoKit } from "@/lib/reserva/kit";
import { FRETE_KIT_INCOMPLETO_CENTAVOS } from "@/lib/reserva/entrega";
import { veioDoPonto } from "@/lib/pontos/indicacao";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { perfisDoUsuario } from "@/lib/reserva/equipe";
import { criarLimitador } from "@/lib/limite-taxa";
import { operacoes, type Acao } from "@/lib/pontos/regras";
import { enviarAvisos, enviarCadastros } from "@/lib/pontos/avisos";

const limite = criarLimitador({ max: 25, janelaMs: 60000 });
export async function executar(acao: Acao, _: string, form: FormData) {
  const {
    data: { user },
  } = await (await createSupabaseServerClient()).auth.getUser();
  if (!user) return "Entre novamente para continuar.";
  const gestor = perfisDoUsuario(user).includes("admin");
  if (!gestor && ["abrir_estoque", "estoque", "conferir", "pagar", "finalizar_direto"].includes(acao))
    return "Acesso restrito à gestão.";
  if (
    !user.phone_confirmed_at &&
    !(
      gestor &&
      [
        "ativar",
        "decidir",
        "preparar",
        "encerrar",
        "estoque",
        "reenviar",
        "pagar",
        "abrir_estoque",
        "conferir",
        "finalizar_direto",
        "cancelar",
        "concluir",
        "desistir",
      ].includes(acao)
    )
  )
    return "Use uma conta com WhatsApp verificado.";
  if (!limite.permitir(user.id + acao))
    return "Espere um minuto para tentar novamente.";
  if (typeof acao !== "string" || !Object.hasOwn(operacoes, acao))
    return "Ação inválida.";
  const validado = operacoes[acao].safeParse(Object.fromEntries(form));
  if (!validado.success && validado.error.issues[0]?.code === "custom")
    return validado.error.issues[0].message;
  if (!validado.success)
    return "Confira os dados, tamanhos e códigos informados.";
  const dados = validado.data;
  const jar = await cookies();
  const db = createSupabaseAdminClient();
  if (acao === "pedido") {
    const pedido = dados as ReturnType<typeof operacoes.pedido.parse>;
    if (!user.phone || !user.phone_confirmed_at) return "Confirme seu WhatsApp.";
    if (pedido.reservaId) {
      if (!comprasAbertas()) return "As compras com o voucher ainda não começaram.";
      const { linhas } = await listarReservasDoTelefone(user.phone);
      const base = reservasAtivas(linhas).find(r => r.id === pedido.reservaId);
      if (!base) return "Reserva indisponível. Volte à sua conta.";
      pedido.aluno = base.aluno;
      pedido.escola = base.escola;
      const completo = pecasDoKit(base.kit).every(p =>
        pedido.itens.some(i => i.sku === p.catalogoId + ":" + i.tamanho && i.qty >= p.quantidade));
      if (pedido.canal === "casa" && !completo) {
        pedido.total += FRETE_KIT_INCOMPLETO_CENTAVOS;
        Object.assign(pedido, { frete: FRETE_KIT_INCOMPLETO_CENTAVOS });
      }
    }
    if (pedido.ponto) Object.assign(pedido, {
      indicada: veioDoPonto(pedido.ponto, jar.get("uj_parceiro")?.value),
    });
    if ((await db.rpc("expirar_estoque")).error) return "Estoque indisponível. Tente novamente.";
  }
  if (acao === "reenviar") {
    if (!gestor) return "Acesso restrito.";
  } else {
    const { error } = await db.rpc("operar_ponto", {
      acao,
      uid_atual: user.id,
      fone: user.phone?.replace(/\D/g, "") ?? "",
      gestor,
      dados,
    });
    if (error) {
      if (error.code === "P0001") {
        if (["pedido","pagar","conferir","estoque"].includes(acao)) refresh();
        return error.message;
      }
      if (error.code === "23505" && acao === "atendente")
        return "Esse número já está associado a uma equipe.";
      if (error.code === "23505" && ["enviar", "revisao"].includes(acao))
        return "Já existe cadastro para este CNPJ. Fale com a gestão para verificar a titularidade.";
      if (error.code === "23505")
        return "Registro já existente. Confira seus pedidos.";
      return "Não foi possível registrar. Atualize a página e confira a situação.";
    }
  }
  if (acao === "identificar") redirect("/parceiro/cadastro?etapa=local");
  if (acao === "local") redirect("/parceiro/cadastro?etapa=documentos");
  if (["enviar", "revisao", "reabrir", "sair", "publicar"].includes(acao))
    redirect("/parceiro");
  if (["decidir", "preparar", "encerrar", "reenviar"].includes(acao))
    await enviarCadastros().catch(() => false);
  if (acao === "pedido") {
    if ("ponto" in dados && dados.ponto) jar.delete("uj_parceiro");
    redirect("/conta/pedidos");
  }
  if (["entrada", "estoque", "reenviar"].includes(acao)) {
    const ok = await enviarAvisos().catch(() => false);
    if (!ok) {
      refresh();
      return "Registro salvo. Há avisos pendentes para a gestão.";
    }
  }
  refresh();
  return "ok";
}
