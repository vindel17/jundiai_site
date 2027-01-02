"use server";
import { correspondeAoKit, revisaoSalva, type Escolhas } from "@/lib/operacao/familia";
import { procurarNaConta } from "@/lib/estoque/registro";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { listarReservasDoTelefone, reservasAtivas } from "@/lib/reserva/consultas";
import { enderecoEntrega, type Endereco } from "@/lib/pontos/endereco";
import { veioDoPonto } from "@/lib/pontos/indicacao";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { perfisDoUsuario } from "@/lib/reserva/equipe";
import { criarLimitador } from "@/lib/limite-taxa";
import { operacoes, type Acao } from "@/lib/pontos/regras";
import { operacaoDisponivel, separacaoHabilitada } from "@/lib/pontos/liberacao";
import { enviarAvisos, enviarCadastros } from "@/lib/pontos/avisos";

const limite = criarLimitador({ max: 25, janelaMs: 60000 });
export async function executar(acao: Acao, _: string, form: FormData) {
  const {
    data: { user },
  } = await (await createSupabaseServerClient()).auth.getUser();
  if (!user) return "Entre novamente para continuar.";
  const gestor = perfisDoUsuario(user).includes("admin");
  if (!gestor && ["abrir_estoque", "limite_loja", "estoque", "conferir", "pagar", "finalizar_direto"].includes(acao))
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
        "limite_loja",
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
  if (acao === "limite_loja" && "quantidade" in dados && dados.quantidade > 0 && !separacaoHabilitada())
    return "A separação antecipada está desativada. Confira o estoque antes de liberá-la.";
  const jar = await cookies();
  const db = createSupabaseAdminClient();
  let endereco: Endereco | undefined;
  if (acao === "aviso" && (!comprasAbertas() || !operacaoDisponivel()))
    return "Os avisos de reposição ainda não estão disponíveis.";
  if (acao === "aviso" && "sku" in dados && user.phone)
    await procurarNaConta(user.phone, [{ sku: dados.sku, qty: 1 }]);
  if (acao === "pedido") {
    const pedido = dados as ReturnType<typeof operacoes.pedido.parse>;
    if (!user.phone || !user.phone_confirmed_at) return "Confirme seu WhatsApp.";
    if (!comprasAbertas()) return "As compras com o voucher ainda não começaram.";
    if (pedido.canal === "loja" && !separacaoHabilitada())
      return "A separação antecipada está pausada. Traga sua lista à loja, sem hora marcada.";
    if (!operacaoDisponivel())
      return "Guarde sua lista e fale com a equipe pelo WhatsApp ou na loja. Nenhum pedido foi feito.";
    if (pedido.reservaId) {
      const { linhas } = await listarReservasDoTelefone(user.phone);
      const base = reservasAtivas(linhas).find(r => r.id === pedido.reservaId);
      if (!base) return "Reserva indisponível. Volte à sua conta.";
      let escolhas: Escolhas = { tamanhos: base.tamanhos, canal: base.entrega ?? "casa", ponto: null };
      if (pedido.versao) {
        const revisao = await db.from("revisao_kit").select("tamanhos,canal,ponto,versao")
          .eq("familia", user.id).eq("reserva", base.id).maybeSingle();
        const valida = revisaoSalva.safeParse(revisao.data);
        if (revisao.error || !valida.success || valida.data.versao !== pedido.versao)
          return "Reabra o kit para consultar a última revisão.";
        escolhas = valida.data;
      }
      if (!correspondeAoKit(base.kit, escolhas, pedido))
        return "As peças ou a entrega mudaram. Reabra o kit e confira o resumo.";
      pedido.aluno = base.aluno;
      pedido.escola = base.escola;
    }
    if (pedido.canal === "casa") {
      const destino = enderecoEntrega.safeParse(Object.fromEntries(form));
      if (!destino.success) return "Confira o destinatário, o CEP e o endereço completo, incluindo a UF.";
      endereco = destino.data;
    }
    if (pedido.ponto) Object.assign(pedido, {
      indicada: veioDoPonto(pedido.ponto, jar.get("uj_parceiro")?.value),
    });
    if ((await db.rpc("expirar_estoque")).error) return "Estoque indisponível. Tente novamente.";
  }
  if (acao === "reenviar") {
    if (!gestor) return "Acesso restrito.";
  } else {
    const loja = acao === "pedido" && "canal" in dados && dados.canal === "loja";
    const rotina = loja ? "solicitar_separacao_loja" : acao === "pedido" ? "criar_pedido_operacao" : "operar_ponto";
    // Ao cancelar pela própria conta, valem as regras da família mesmo para um administrador.
    const comoGestao = gestor && !(acao === "cancelar" && form.get("origem") === "familia");
    const { error } = await db.rpc(rotina, {
      ...(acao === "pedido" ? {} : { acao, gestor: comoGestao }),
      uid_atual: user.id,
      fone: user.phone?.replace(/\D/g, "") ?? "",
      dados,
      ...(endereco ? { p_endereco: endereco } : {}),
    });
    if (error) {
      if (error.code === "P0001") {
        if (acao === "pedido" && "itens" in dados && user.phone && /saldo insuficiente|peça em conferência/i.test(error.message))
          await procurarNaConta(user.phone, dados.itens);
        if (["pedido","pagar","conferir","estoque"].includes(acao)) refresh();
        return error.message;
      }
      if (error.code === "23505" && acao === "pedido" && "reservaId" in dados && dados.reservaId) {
        const atual = await db.from("venda_ponto").select("id").eq("familia", user.id)
          .eq("reserva_id", dados.reservaId).neq("estado", "cancelado").maybeSingle();
        if (atual.data) redirect("/conta/pedidos#pedido-" + atual.data.id);
      }
      if (error.code === "23505" && loja && "venda" in dados) {
        const anterior = await db.from("venda_ponto").select("id").eq("familia", user.id)
          .eq("id", dados.venda).maybeSingle();
        if (anterior.data) redirect("/conta/pedidos#pedido-" + anterior.data.id);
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
    redirect("/conta/pedidos#pedido-" + ("venda" in dados ? dados.venda : ""));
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
