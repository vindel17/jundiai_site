import { abrirFila, registrarRespostaBot, TEXTO_FILA } from "../atendimento";
import { reservaAberta } from "@/lib/reserva/kit";
import { avisarFila } from "../fila-aviso";
import { enviarBotoes, enviarTexto } from "../enviar";
import { lerBaseBot } from "../ia/base";
import { completar } from "../ia/claude";
import { consultarDisponibilidade } from "../ia/ferramentas";
import { comHistorico, historicoDe, paraModelo, type TurnoIa } from "../ia/historico";
import { instrucoes, SAUDACAO, textoParaFamilia } from "../ia/regras";
import { ID } from "../intencao";
import type { ResultadoTurno, Sessao } from "../sessao";
import type { EntradaUsuario } from "../tipos";

const PASSO = "ia_atendimento";

type Turno = {
  waId: string;
  mensagemId: string;
  pergunta: string;
  emFila: boolean;
  chamouEquipe: boolean;
  erroFila: unknown;
  consultas: Set<string>;
};

/** Dados de outro fluxo não entram no histórico da IA. O rascunho da reserva volta pelo agente. */
function dadosDaIa(sessao: Sessao) {
  return sessao.passo.startsWith("ia_") ? sessao.dados : {};
}

export async function abrirIa(sessao: Sessao): Promise<ResultadoTurno> {
  await enviarBotoes(sessao.waId, SAUDACAO, [
    reservaAberta()
      ? { id: ID.menuReservar, titulo: "Reservar uniforme" }
      : { id: ID.menuComprar, titulo: "Escolher peças" },
    { id: ID.iaPessoa, titulo: "Falar com pessoa" },
  ]);
  return {
    passo: PASSO,
    dados: comHistorico({}, [
      { papel: "usuario", texto: "Falar com atendente" },
      { papel: "loja", texto: SAUDACAO },
    ]),
  };
}

async function executar(turno: Turno, nome: string, entrada: Record<string, unknown>) {
  if (nome === "consultar_disponibilidade") {
    const resultado = await consultarDisponibilidade(entrada, turno.waId);
    if (resultado.situacao !== "incompleta") turno.consultas.add(resultado.texto);
    return JSON.stringify(resultado);
  }
  if (nome === "chamar_equipe") {
    try {
      if (!turno.emFila) await entrarNaFila(turno.waId, turno.mensagemId, turno.pergunta);
      turno.chamouEquipe = true;
    } catch (erro) {
      turno.erroFila = erro;
      return JSON.stringify({ ok: false, texto: "Não foi possível chamar a equipe." });
    }
    return JSON.stringify({
      ok: true,
      texto: "A equipe foi chamada. Responda só à dúvida. Não diga que alguém vai responder.",
    });
  }
  return JSON.stringify({ ok: false, texto: "Ferramenta desconhecida. Não invente o resultado." });
}

async function entrarNaFila(waId: string, mensagemId: string, texto: string) {
  const estado = await abrirFila(waId, mensagemId, texto);
  if (estado === "novo") await avisarFila(waId, texto);
  return estado;
}

async function cairNaFila(waId: string, mensagemId: string, pergunta: string) {
  try {
    await entrarNaFila(waId, mensagemId, pergunta);
    await enviarTexto(waId, TEXTO_FILA);
  } catch (erro) {
    console.error("Falha ao abrir a fila do WhatsApp", erro);
    await enviarTexto(waId, "Não consegui chamar a equipe agora. Tente de novo em instantes.").catch(
      (falha) => console.error("Falha ao avisar a família", falha),
    );
  }
}

/** `emFila`: a equipe já foi chamada e ninguém assumiu. A IA responde só à dúvida. */
export async function continuarIa(
  sessao: Sessao,
  entrada: EntradaUsuario,
  emFila = false,
): Promise<ResultadoTurno> {
  const dados = dadosDaIa(sessao);
  const historico = historicoDe(dados);
  const pergunta = entrada.texto.trim();
  if (!pergunta) {
    await enviarTexto(sessao.waId, "Me conta por escrito o que você precisa.");
    return { passo: PASSO, dados };
  }

  const turno: Turno = {
    waId: sessao.waId,
    mensagemId: entrada.mensagemId,
    pergunta,
    emFila,
    chamouEquipe: false,
    erroFila: null,
    consultas: new Set(),
  };
  try {
    const base = await lerBaseBot().catch((erro: unknown) => {
      console.error("Falha ao ler a base do bot", erro);
      return { texto: "", atualizadoEm: null, autor: "" };
    });
    const resultado = await completar({
      sistema: instrucoes(base.texto, emFila),
      mensagens: paraModelo(historico, pergunta),
      executar: (nome, valores) => executar(turno, nome, valores),
    });
    if (turno.erroFila) throw turno.erroFila;

    // O modelo interpreta a pergunta. Só o sistema informa a disponibilidade.
    let texto = [...turno.consultas].join("\n\n") || textoParaFamilia(resultado.texto, pergunta);
    if (!texto && turno.chamouEquipe && !emFila) texto = TEXTO_FILA;
    if (texto) await enviarTexto(sessao.waId, texto);
    if (texto && (emFila || turno.chamouEquipe)) {
      await registrarRespostaBot(sessao.waId, texto).catch((erro: unknown) =>
        console.error("Falha ao guardar a resposta da IA na fila", erro),
      );
    }
    const turnos: TurnoIa[] = [...historico, { papel: "usuario", texto: pergunta }];
    if (texto) turnos.push({ papel: "loja", texto });
    return { passo: PASSO, dados: comHistorico(dados, turnos) };
  } catch (erro) {
    console.error("Falha no atendimento por IA", { waId: sessao.waId, erro });
    // Na fila, a mensagem já está com a equipe e o aviso já foi dado.
    if (!emFila) await cairNaFila(sessao.waId, entrada.mensagemId, pergunta);
    return { passo: PASSO, dados };
  }
}
