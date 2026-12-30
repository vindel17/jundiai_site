/**
 * Ponto de entrada do agente.
 *
 * Identifica o número, guarda o estado e despacha o turno. A regra de negócio
 * continua em `lib/comandos/*` — daqui só sai conversa.
 */

import { etapasDoTurno } from "@/lib/metrica/etapas";
import { registrarEtapas } from "@/lib/metrica/registrar";
import { lerOrigem, origemDireta } from "@/lib/reserva/origem";
import { gravarPreferenciaVoucher } from "@/lib/reserva/aviso-voucher";
import { campanha } from "@/lib/voucher/campanha";
import { urlSite } from "./site";
import { listarReservasDoTelefone, reservasAtivas } from "@/lib/reserva/consultas";
import { FalhaAoRegistrarEntrada, registrarEntrada, registrarRespostaBot, TEXTO_FILA } from "./atendimento";
import { carregarConversa, salvarConversa } from "./conversa";
import { enviarTexto } from "./enviar";
import { mostrarBeneficios } from "./fluxos/beneficios";
import { abrirIa, continuarIa } from "./fluxos/ia-atendimento";
import { consultarCompra, iniciarCompra, pedidoOuLista } from "./fluxos/compra";
import { continuarMinhasReservas, iniciarMinhasReservas } from "./fluxos/minhas-reservas";
import { continuarReserva, iniciarReserva } from "./fluxos/reserva";
import { manterRascunho, origemDosDados } from "./fluxos/reserva-estado";
import { perfilPorWaId } from "./identidade";
import {
  comandoDeMenu,
  escolheuBeneficios,
  escolheuComprar,
  escolheuIa,
  escolheuMinhasReservas,
  escolheuReservar,
  ID,
  pediuPessoa,
  precisaConferencia,
  querMenu,
} from "./intencao";
import { avisarFila } from "./fila-aviso";
import { mostrarMenu } from "./menu";
import type { ResultadoTurno, Sessao } from "./sessao";
import type { EntradaUsuario } from "./tipos";

export async function processarEntrada(entrada: EntradaUsuario) {
  const comando = entrada.tipo === "texto" ? entrada.texto.trim().toUpperCase() : "";
  const pediuAviso = /^QUERO O AVISO[.!]?$/.test(comando);
  const pediuParar = /^PARAR[.!]?$/.test(comando);
  let respostaAviso: string | null = null;
  if (pediuAviso || pediuParar) {
    try {
      const etapa = campanha();
      if (pediuAviso && etapa.fase === "compras") {
        respostaAviso = `Consulte seu saldo no aplicativo CIJUN Benefícios. Para escolher as peças, acesse ${urlSite("/comprar")}.`;
      } else if (pediuAviso && reservasAtivas((await listarReservasDoTelefone(entrada.waId)).linhas).length === 0) {
        respostaAviso = etapa.fase === "reservas"
          ? "Faça sua pré-reserva primeiro. No menu, toque em *Reservar uniforme*."
          : `As reservas terminaram. Você pode escolher as peças sem reserva em ${urlSite("/comprar")}.`;
      } else {
        const aceita = await gravarPreferenciaVoucher(entrada.waId, pediuAviso, "whatsapp", entrada.enviadaEm);
        respostaAviso = aceita
          ? "Sua preferência foi registrada. Para cancelar o aviso, mande *PARAR*."
          : "O aviso do voucher está desativado." +
            (etapa.fase === "compras" ? "" : " Para voltar a receber, mande *QUERO O AVISO*.");
      }
    } catch (erro) {
      throw new FalhaAoRegistrarEntrada("Não consegui registrar a preferência do voucher.", { cause: erro });
    }
  }
  const conferir = !entrada.escolha && precisaConferencia(entrada.texto);
  const listaAntiga = /^Olá! Quero finalizar meu pedido no Uniforme Jundiaí\./i.test(entrada.texto.trim());
  const pediu = !!conferir || listaAntiga || pediuPessoa(entrada.escolha, entrada.texto);
  const rota = await registrarEntrada(entrada, pediu);
  if (respostaAviso) {
    if (rota !== "duplicada") await enviarTexto(entrada.waId, respostaAviso);
    return;
  }
  if (rota === "novo" || (rota === "fila" && pediu)) {
    let mensagem = conferir === "pagamento"
      ? "A equipe vai conferir o pagamento com você. Se já pagou ou teve dúvida sobre o débito, não pague de novo. Não envie senha nem QR Code pelo WhatsApp."
      : listaAntiga ? "Recebi sua lista. A equipe vai conferir as peças com você. Nenhum pagamento foi feito por esta conversa."
      : TEXTO_FILA;
    if (entrada.escolha === ID.iaPessoa) {
      const contexto = await carregarConversa(entrada.waId).catch(() => null);
      const codigo = contexto?.dados.codigo;
      if (contexto?.passo === "compra_lista" && typeof codigo === "string" && /^UJ1-[A-Z0-9-]{1,60}$/.test(codigo)) {
        mensagem += `\nLista consultada · ${codigo} · ${contexto.dados.casa ? "Entrega em casa" : "Retirada na loja"}`;
      }
    }
    await enviarTexto(entrada.waId, mensagem);
    if (mensagem !== TEXTO_FILA) await registrarRespostaBot(entrada.waId, mensagem).catch(() => undefined);
    if (rota === "novo") {
      // Evite encaminhar dados financeiros e nomes de alunos de resumos antigos em notificações.
      const aviso = conferir ? "Conferir " + conferir : listaAntiga ? "Conferir lista do site" : entrada.texto;
      await avisarFila(entrada.waId, aviso);
    }
    return;
  }
  if (rota !== "bot" && rota !== "fila") return;

  const gravada = await carregarConversa(entrada.waId);
  const sessao: Sessao = {
    waId: entrada.waId,
    perfilId: gravada.perfilId ?? (await perfilPorWaId(entrada.waId)),
    passo: gravada.passo,
    dados: gravada.dados,
  };

  const turno = manterRascunho(sessao, await despachar(sessao, entrada, rota === "fila"));
  void registrarEtapas({
    canal: "whatsapp",
    pessoa: entrada.waId,
    etapas: etapasDoTurno(turno.passo, turno.dados),
    origem: turno.passo.startsWith("reserva_")
      ? origemDosDados(turno.dados)
      : (lerOrigem(entrada.texto) ?? origemDireta()),
  });
  await salvarConversa(entrada.waId, {
    perfilId: turno.perfilId !== undefined ? turno.perfilId : sessao.perfilId,
    passo: turno.passo,
    dados: turno.dados,
  });
}

/**
 * `emFila`: a equipe foi chamada e ninguém assumiu. Menu, reserva e compra
 * continuam funcionando; o que sobrar vai para a IA.
 */
async function despachar(
  sessao: Sessao,
  entrada: EntradaUsuario,
  emFila: boolean,
): Promise<ResultadoTurno> {
  const { escolha, texto } = entrada;
  const emIa = sessao.passo.startsWith("ia_");
  const textoLivre = !escolha && texto.trim() !== "";

  if (querMenu(escolha, texto)) return mostrarMenu(sessao);
  if (escolheuIa(escolha, texto) && !emIa) return abrirIa(sessao);
  const pedido = await pedidoOuLista(sessao, entrada);
  if (pedido) return pedido;
  const compras = campanha().fase === "compras";
  // Em janeiro ainda pode haver conversas de dezembro paradas na edição da pré-reserva.
  if (compras) {
    const compra = await consultarCompra(sessao, entrada);
    if (compra) return compra;
  }

  if (escolheuMinhasReservas(escolha, texto) && !sessao.passo.startsWith("reserva_")) {
    return iniciarMinhasReservas(sessao);
  }
  if (sessao.passo.startsWith("minhas_")) return continuarMinhasReservas(sessao, entrada);

  if (
    escolheuReservar(escolha, texto) &&
    !sessao.passo.startsWith("reserva_")
  ) {
    return iniciarReserva(sessao, lerOrigem(texto) ?? origemDireta());
  }

  if (sessao.passo.startsWith("reserva_")) {
    return continuarReserva(sessao, entrada);
  }

  const origem = lerOrigem(texto);
  if (origem && (sessao.passo === "inicio" || sessao.passo === "menu")) {
    return iniciarReserva(sessao, origem);
  }

  // O contexto de compra não pode prender dúvidas de pagamento ou troca na vitrine.
  if (!compras && (!emIa || !textoLivre)) {
    const compra = await consultarCompra(sessao, entrada);
    if (compra) return compra;
  }

  // Na conversa com a IA, uma pergunta que cita "benefício" ou "uniforme novo" não muda de fluxo.
  if (emIa && textoLivre && !comandoDeMenu(texto)) return continuarIa(sessao, entrada, emFila);

  if (escolheuComprar(escolha, texto)) {
    return iniciarCompra(sessao);
  }
  if (escolheuBeneficios(escolha, texto)) return mostrarBeneficios(sessao);

  if (emIa) return continuarIa(sessao, entrada, emFila);

  // O que o bot inicial não entende vai para a IA, não de volta ao menu.
  if (textoLivre || emFila) return continuarIa(sessao, entrada, emFila);
  return mostrarMenu(sessao);
}
