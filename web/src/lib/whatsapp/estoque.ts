import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { identidadeTelefone, registrarProcura } from "@/lib/estoque/registro";
import { lerLista } from "@/lib/lista-pecas";
import { linhasDoRascunho } from "@/lib/pedido-rascunho";
import { calcTotalCents, type PedidoLine } from "@/lib/pedido-state";
import { consultarSeparacaoLoja, rede } from "@/lib/pontos/dados";
import { operacoes } from "@/lib/pontos/regras";
import { freteDaFamilia } from "@/lib/reserva/entrega";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";
import { urlSite } from "./site";
import type { Sessao } from "./sessao";

export function linhasDaLista(codigo: string) {
  const draft = lerLista(codigo);
  return draft ? linhasDoRascunho(draft) : [];
}

/** Somente itens validados. A conta e o estoque são conferidos de novo no site. */
function linkLista(itens: PedidoLine[], casa: boolean) {
  const selecao = itens.map(i => [i.itemId, i.tamanho, i.qty].join(":")).join(",");
  return urlSite("/comprar?itens=" + selecao + (casa ? "&receber=casa" : ""));
}

const visita = "Você também pode vir direto à loja, sem marcar horário. Será um prazer ajudar!";

/** Uma leitura para toda a lista, sem criar venda nem reter uma segunda vez o saldo da central. */
export async function consultarLista(itens: PedidoLine[], casa = false, telefone?: string) {
  const aberta = comprasAbertas();
  const central = aberta ? await rede("familia").catch(() => null) : null;
  const saldos = central?.direto && !central.erro ? central.saldos : null;
  if (telefone) await registrarProcura("whatsapp", identidadeTelefone(telefone), itens, saldos);
  const faltas: PedidoLine[] = [];
  let semContagem = false;
  const hora = new Date(central?.agora ?? Date.now()).toLocaleTimeString("pt-BR", {
    hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo",
  });
  const linhas = itens.map(item => {
    const nome = getCatalogItem(item.itemId)!.name;
    const descricao = `${item.qty} × ${nome} · tam. ${item.tamanho}`;
    if (!saldos) return descricao;
    const saldo = saldos[item.itemId + ":" + item.tamanho];
    if (saldo === undefined) { semContagem = true; return descricao + " · em conferência"; }
    if (saldo >= item.qty) return descricao + ` · disponível (${saldo} no total)`;
    faltas.push(item);
    return descricao + (saldo ? ` · só ${saldo} agora` : " · em falta");
  });
  const situacao = !saldos || semContagem ? "confirmar" : faltas.length ? "falta" : "disponivel";
  const separar = situacao === "disponivel" && !casa
    ? await consultarSeparacaoLoja().catch(() => null) : null;
  const valor = calcTotalCents(itens);
  const frete = freteDaFamilia(valor, casa);
  const orientacao = !aberta
    ? `Você já pode guardar sua lista. As compras com o voucher começam em ${COMPRAS_VOUCHER_LABEL}. O estoque será conferido na compra.`
    : !saldos || semContagem ? "Não consegui confirmar o estoque agora. Você pode guardar a lista pelo link e pedir ajuda à equipe por aqui."
    : faltas.length && central?.fila ? "No link, abra o resumo para entrar na fila de reserva gratuita. Você também pode pedir só o aviso de reposição."
    : faltas.length ? "Você pode ajustar sua lista no site. Para os tamanhos sem nenhuma unidade, peça o aviso de reposição."
    : casa ? "Simulação de frete · " + (frete ? `${formatBRL(frete)} por Pix.` : "Entrega grátis para esta lista.") +
        " Confira as opções para seu endereço no site. O pagamento com o voucher é presencial."
    : separar ? "Para adiantar, peça a separação no site. Em Meus pedidos, acompanhe até a sacola estar pronta. O voucher é pago na loja."
    : separar === false ? "A separação antecipada está pausada. A equipe pode ajudar na loja."
    : "Não consegui conferir a fila de separação agora. Veja as opções no site.";
  const texto = [
    ...(saldos ? [`Estoque geral às ${hora} · aguarde a confirmação antes de ir buscar.`] : []),
    ...linhas,
    `Valor das peças da lista · ${formatBRL(valor)}`,
    "",
    orientacao,
    "Consultar a lista não reserva as peças nem confirma retirada ou entrega.",
    linkLista(itens, casa),
    "",
    visita,
  ].join("\n");
  return { situacao, texto, faltas };
}

/** O botão identifica a consulta, nunca o telefone ou a conta. A RPC evita avisos duplicados. */
export async function pedirReposicao(sessao: Sessao, codigo: string) {
  const itens = linhasDaLista(codigo);
  if (itens.length !== 1 || codigo !== sessao.dados.aviso || !comprasAbertas()) {
    return "Vamos conferir de novo? Escreva a peça e o tamanho, por exemplo, *bermuda 8*.";
  }
  const dados = operacoes.aviso.parse(itens[0]);
  const fallback = "Não consegui registrar o aviso por aqui. Confira o tamanho e peça o aviso pelo site.\n" +
    linkLista(itens, sessao.dados.casa === true);
  if (!sessao.perfilId) return fallback;
  try {
    const { error } = await createSupabaseAdminClient().rpc("operar_ponto", {
      acao: "aviso", gestor: false, uid_atual: sessao.perfilId, fone: sessao.waId, dados,
    });
    if (error) return fallback;
    return `Anotei seu pedido de aviso por WhatsApp para ${dados.peca} tamanho ${dados.tamanho}. O aviso não reserva a peça.`;
  } catch {
    return fallback;
  }
}
