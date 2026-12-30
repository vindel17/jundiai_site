/**
 * Pré-reserva gratuita do kit 2027 pelo WhatsApp.
 * Escola e nome do(a) aluno(a), opção do kit, tamanhos, revisão e confirmação.
 * Não mostra preço. A origem chega na primeira mensagem (panfleto, rede ou anúncio).
 */

import { fichaEscola } from "@/data/escolas";
import { buscarEscolas } from "@/lib/reserva/escolas";
import { reservaAberta, type KitGenero } from "@/lib/reserva/kit";
import type { Origem } from "@/lib/reserva/origem";
import { enviarBotoes, enviarLista, enviarTexto } from "../enviar";
import { querContinuarReserva, querMenu } from "../intencao";
import { mostrarMenu } from "../menu";
import { urlSite } from "../site";
import { dadoTexto, type ResultadoTurno, type Sessao } from "../sessao";
import type { EntradaUsuario } from "../tipos";
import {
  ESC,
  KIT_F,
  KIT_M,
  RECOMECAR,
  RETOMAR,
  comRascunho,
  escolasDosDados,
  guardarOrigem,
  lerRascunho,
  origemDosDados,
  semChave,
} from "./reserva-estado";
import {
  botoesKit,
  mostrarKits,
  perguntarEscola,
  perguntarModo,
  perguntarNome,
  repetirPergunta,
  seguir,
} from "./reserva-perguntas";
import { passoConfirma, passoCorrigir, passoOutraEscola, passoOutro } from "./reserva-revisao";
import {
  passoAjuda,
  passoEntrega,
  passoModo,
  passoTamanho,
  passoTamanhoUnico,
} from "./reserva-tamanhos";

type Passo = (sessao: Sessao, entrada: EntradaUsuario) => Promise<ResultadoTurno>;

const PASSOS: Record<string, Passo> = {
  reserva_retomar: passoRetomar,
  reserva_escola: passoEscola,
  reserva_nome: passoNome,
  reserva_kit: passoKit,
  reserva_modo: passoModo,
  reserva_tamanho_unico: passoTamanhoUnico,
  reserva_tamanho: passoTamanho,
  reserva_ajuda: passoAjuda,
  reserva_entrega: passoEntrega,
  reserva_confirma: passoConfirma,
  reserva_corrigir: passoCorrigir,
  reserva_outro: passoOutro,
  reserva_outra_escola: passoOutraEscola,
};

export async function iniciarReserva(
  sessao: Sessao,
  origem: Origem,
): Promise<ResultadoTurno> {
  if (!reservaAberta()) {
    await enviarTexto(
      sessao.waId,
      `As pré-reservas terminaram em 31 de dezembro. Consulte sua reserva em ${urlSite("/conta")} ou escolha as peças sem reserva em ${urlSite("/comprar")}.`,
    );
    return mostrarMenu(sessao);
  }

  const rascunho = lerRascunho(sessao.dados);
  if (rascunho) {
    const nome = dadoTexto(rascunho.dados, "aluno");
    await enviarBotoes(
      sessao.waId,
      `Você começou uma pré-reserva${nome ? ` para ${nome}` : ""} e parou no meio. Quer continuar de onde parou?`,
      [
        { id: RETOMAR, titulo: "Continuar" },
        { id: RECOMECAR, titulo: "Começar de novo" },
      ],
    );
    return { passo: "reserva_retomar", dados: comRascunho(guardarOrigem(origem), rascunho) };
  }

  return perguntarEscola(
    sessao.waId,
    guardarOrigem(origem),
    "Quer evitar filas e a correria de procurar uniforme na volta às aulas? A pré-reserva gratuita guarda as escolhas do aluno para você conferir quando o voucher liberar. Você pode pedir um aviso por aqui e decidir depois se quer comprar.",
  );
}

export async function continuarReserva(
  sessao: Sessao,
  entrada: EntradaUsuario,
): Promise<ResultadoTurno> {
  if (querMenu(entrada.escolha, entrada.texto)) return mostrarMenu(sessao);
  if (!reservaAberta()) return iniciarReserva(sessao, origemDosDados(sessao.dados));
  if (querContinuarReserva(entrada.texto) && sessao.passo !== "reserva_retomar") {
    return repetirPergunta(sessao.waId, sessao.passo, sessao.dados);
  }

  const passo = PASSOS[sessao.passo];
  if (!passo) return iniciarReserva(sessao, origemDosDados(sessao.dados));
  return passo(sessao, entrada);
}

async function passoRetomar(sessao: Sessao, entrada: EntradaUsuario): Promise<ResultadoTurno> {
  const rascunho = lerRascunho(sessao.dados);
  const origem = origemDosDados(sessao.dados);
  if ((entrada.escolha === RETOMAR || querContinuarReserva(entrada.texto)) && rascunho) {
    return repetirPergunta(sessao.waId, rascunho.passo, rascunho.dados);
  }
  if (entrada.escolha === RECOMECAR || !rascunho) {
    return iniciarReserva({ ...sessao, dados: guardarOrigem(origem) }, origem);
  }
  return iniciarReserva(sessao, origem);
}

async function passoEscola(sessao: Sessao, entrada: EntradaUsuario): Promise<ResultadoTurno> {
  const indice = entrada.escolha?.startsWith(ESC)
    ? Number(entrada.escolha.slice(ESC.length))
    : Number.NaN;
  const escolhida = escolasDosDados(sessao.dados)[indice];
  if (escolhida) {
    const dados = { ...semChave(sessao.dados, "escolas"), escola: escolhida };
    return seguir(sessao.waId, dados, () => perguntarNome(sessao.waId, dados));
  }

  const busca = buscarEscolas(entrada.texto);
  if (busca.escolas.length === 0) {
    await enviarTexto(
      sessao.waId,
      "Não encontrei essa escola. Digite outro trecho do nome, como aparece na lista da rede municipal.",
    );
    return { passo: "reserva_escola", dados: sessao.dados };
  }
  if (busca.restantes > 0) {
    await enviarTexto(
      sessao.waId,
      "Achei várias. Digite mais um pedaço do nome para eu reduzir a lista.",
    );
    return { passo: "reserva_escola", dados: sessao.dados };
  }

  await enviarLista(
    sessao.waId,
    "Qual destas é a escola?",
    "Escolher escola",
    busca.escolas.map((nome, i) => ({
      id: `${ESC}${i}`,
      titulo: nome.slice(0, 24),
      descricao: (fichaEscola(nome)?.bairro ?? nome).slice(0, 72),
    })),
  );
  return { passo: "reserva_escola", dados: { ...sessao.dados, escolas: busca.escolas } };
}

/** "lucas." vira "Lucas"; mantém nomes compostos como "Ana Clara". */
export function nomeDoAluno(texto: string) {
  return texto
    .replace(/[^\p{L}\s'-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40)
    .split(" ")
    .map((parte) => parte.charAt(0).toLocaleUpperCase("pt-BR") + parte.slice(1))
    .join(" ");
}

async function passoNome(sessao: Sessao, entrada: EntradaUsuario): Promise<ResultadoTurno> {
  const nome = entrada.escolha ? "" : nomeDoAluno(entrada.texto);
  if (nome.length < 2) {
    await enviarTexto(sessao.waId, "Me diga o primeiro nome do(a) aluno(a).");
    return { passo: "reserva_nome", dados: sessao.dados };
  }
  const dados = { ...sessao.dados, aluno: nome };
  return seguir(sessao.waId, dados, () => mostrarKits(sessao.waId, dados));
}

function kitEscolhido(entrada: EntradaUsuario): KitGenero | null {
  const texto = entrada.texto.toLowerCase();
  if (entrada.escolha === KIT_F || /saia|femin/.test(texto)) return "feminino";
  if (entrada.escolha === KIT_M || /bermuda|mascul/.test(texto)) return "masculino";
  return null;
}

async function passoKit(sessao: Sessao, entrada: EntradaUsuario): Promise<ResultadoTurno> {
  const kit = kitEscolhido(entrada);
  if (!kit) {
    await botoesKit(sessao.waId, "Toque em uma das opções do kit:");
    return { passo: "reserva_kit", dados: sessao.dados };
  }
  const dados = { ...sessao.dados, kit };
  return seguir(sessao.waId, dados, () => perguntarModo(sessao.waId, dados));
}
