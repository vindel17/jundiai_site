/** A consulta e a lista são públicas. A confirmação do pedido fica na conta do site. */
import { CATALOGO, getCatalogItem, TAMANHOS, type Tamanho } from "@/data/catalogo";
import { SITE } from "@/lib/constants";
import { codigoDaLista, kitSugerido } from "@/lib/lista-pecas";
import { linhasDoRascunho, QTD_MAX } from "@/lib/pedido-rascunho";
import type { PedidoLine } from "@/lib/pedido-state";
import { enviarBotoes, enviarImagem, enviarLista, enviarTexto } from "../enviar";
import { consultarLista, linhasDaLista, pedirReposicao } from "../estoque";
import { assuntoPedido, detectarModelo, ID, textoLimpo } from "../intencao";
import { dadoTexto, type ResultadoTurno, type Sessao } from "../sessao";
import { urlSite } from "../site";
import type { EntradaUsuario } from "../tipos";

const ajuda = { id: ID.iaPessoa, titulo: "Falar com pessoa" };
const outra = { id: ID.compraOutra, titulo: "Outra peça" };
const KIT_BERMUDA = "kit-bermuda";
const KIT_SAIA = "kit-saia";

export async function iniciarCompra(sessao: Sessao): Promise<ResultadoTurno> {
  await enviarLista(
    sessao.waId,
    [
      "Qual peça você procura? Escolha abaixo ou escreva, por exemplo, *bermuda 8*.",
      "",
      `Você também pode montar sua lista em ${urlSite("/comprar")}`,
    ].join("\n"),
    "Escolher peça ou kit",
    [
      { id: ID.compraKit, titulo: "Kit completo", descricao: "Com bermuda ou short-saia" },
      ...CATALOGO.map((item) => ({
        id: ID.pecaPrefixo + item.id,
        titulo: item.name,
        descricao: item.hint,
      })),
      { id: ID.compraSite, titulo: "Montar no site", descricao: "Escolher peças e tamanhos diferentes" },
    ],
  );
  return { passo: "compra_peca", dados: {} };
}

function tamanhoDe(texto: string) {
  // Não confundir idade, quantidade, horário ou medida da criança com o tamanho da roupa.
  const candidatos = texto.match(/\b(?:0?[468]|1[0246]|[pmg])\b(?!\s*(?:anos?\b|meses?\b|cm\b|kg\b|h(?:oras?)?\b|reais\b|:|\/|pecas?\b))/g);
  if (candidatos?.length !== 1) return;
  const valor = candidatos[0].replace(/^0/, "").toUpperCase();
  return TAMANHOS.find(t => t === valor);
}

function medidas(t: string) {
  const qtd = t.match(/\b(\d+)\s+(?=bermudas?|calcas?|casacos?|blusas?|camisetas?|shorts?|saias?)/);
  const tamanho = tamanhoDe(qtd ? t.replace(qtd[0], "") : t);
  return { tamanho, quantidade: qtd ? Number(qtd[1]) : undefined };
}

// Só aplica uma diferença explícita, como "kit com bermuda, tudo 8, só a blusa 10".
function kitComAjustes(t: string, modelo: string) {
  const partes = t.split(/[,;+]|\b(?:e|mas|exceto|so)\b/);
  const base = partes.find(parte => /\b(?:tudo|todas?|todos?|kit)\b/.test(parte) && tamanhoDe(parte));
  const tamanho = base && tamanhoDe(base);
  if (!tamanho) return;
  const itens = listaDoModelo(modelo, tamanho, 1);
  for (const parte of partes) {
    if (parte === base) continue;
    const ajuste = tamanhoDe(parte);
    if (!ajuste) continue;
    const item = itens.find(i => i.itemId === detectarModelo(null, parte));
    if (!item) return;
    item.tamanho = ajuste;
  }
  return itens;
}

function ehKit(modelo: string) {
  return modelo === KIT_BERMUDA || modelo === KIT_SAIA;
}

async function mostrarTamanhos(sessao: Sessao, modelo: string, qty: number): Promise<ResultadoTurno> {
  const peca = getCatalogItem(modelo);
  if (peca?.image.endsWith(".jpg")) {
    await enviarImagem(sessao.waId, urlSite(peca.image), peca.name);
  }
  const link = peca ? urlSite("/comprar?peca=" + peca.id) : urlSite("/comprar");
  const nome = peca?.name ?? (modelo === KIT_BERMUDA ? "Kit com bermuda" : "Kit com short-saia");
  await enviarLista(sessao.waId,
    `${nome} · Qual tamanho você quer consultar?\n\nPara conferir medidas, acesse ${urlSite("/guia-de-tamanhos")}\nPara ajustar a lista, acesse ${link}`,
    "Ver tamanhos",
    TAMANHOS.map(t => ({
      id: ID.compraTamanho + [modelo, t, qty].join("."), titulo: "Tamanho " + t,
    })),
  );
  return { passo: "compra_vitrine", dados: { modelo, qty } };
}

async function oferecerLista(sessao: Sessao, itens: PedidoLine[], casa = false): Promise<ResultadoTurno> {
  const codigo = codigoDaLista(itens);
  if (!codigo) {
    await enviarTexto(sessao.waId, `Não consegui ler a lista. Confira o código UJ1 ou monte a lista em ${urlSite("/comprar")}.`);
    return { passo: "compra_peca", dados: {} };
  }
  const { texto, faltas, situacao } = await consultarLista(itens, casa, sessao.waId);
  const aviso = sessao.perfilId && itens.length === 1 && faltas.length && itens[0].qty === 1
    ? codigo : null;
  // O link funciona também quando o cliente de WhatsApp não abre links dentro de botões.
  await enviarTexto(sessao.waId, texto);
  await enviarBotoes(sessao.waId, "Posso ajudar em mais alguma coisa?", [
    ...(aviso ? [{ id: ID.compraAviso + aviso, titulo: "Avisar reposição" }] : []),
    ...(situacao === "disponivel" ? [casa
      ? { id: ID.compraLoja + codigo, titulo: "Consultar retirada" }
      : { id: ID.compraCasa + codigo, titulo: "Simular frete" }] : []),
    outra,
    ajuda,
  ]);
  return { passo: "compra_lista", dados: { codigo, casa, aviso } };
}

function listaDoModelo(modelo: string, tamanho: Tamanho, qty: number) {
  if (ehKit(modelo)) {
    return linhasDoRascunho(kitSugerido(modelo === KIT_BERMUDA ? "masculino" : "feminino", tamanho));
  }
  return [{ itemId: modelo, tamanho, qty }];
}

export async function pedidoOuLista(
  sessao: Sessao,
  { escolha, texto }: EntradaUsuario,
): Promise<ResultadoTurno | null> {
  const assunto = assuntoPedido(escolha, texto);
  if (assunto) {
    const ajudaPedido = {
      troca: "Para trocar uma peça, abra o pedido e escolha a opção de troca. Se precisar, a equipe ajuda a conferir o tamanho antes da visita.",
      pagamento: "Na loja, use o aplicativo CIJUN Benefícios para pagar com o voucher. O código do pedido ajuda a equipe a encontrar a sacola. Não envie senha nem QR Code por aqui.",
      pedido: "Acompanhe a separação, a retirada ou a entrega em Meus pedidos. A família é sempre bem-vinda à loja, sem marcar horário.",
    }[assunto];
    await enviarTexto(sessao.waId, ajudaPedido + "\n" + urlSite("/conta/pedidos"));
    await enviarBotoes(sessao.waId, "Precisa de ajuda da equipe?", [ajuda, { id: "menu", titulo: "Menu" }]);
    return { passo: "menu", dados: {} };
  }
  if (!escolha) {
    const codigo = texto.match(/(?:^|\s)(UJ1-[^\s]+)(?:\s|$)/i)?.[1];
    if (codigo) return oferecerLista(sessao, linhasDaLista(codigo), /recebimento: entrega em casa/i.test(texto));
  }
  return null;
}

/** Devolve null se a conversa mudou de assunto, para a pergunta seguir ao atendimento. */
export async function consultarCompra(
  sessao: Sessao,
  { escolha, texto }: EntradaUsuario,
): Promise<ResultadoTurno | null> {
  if (escolha === ID.compraOutra || escolha === ID.menuComprar) return iniciarCompra(sessao);
  if (escolha?.startsWith(ID.compraCasa) || escolha?.startsWith(ID.compraLoja)) {
    const casa = escolha.startsWith(ID.compraCasa);
    const codigo = escolha.slice((casa ? ID.compraCasa : ID.compraLoja).length);
    return oferecerLista(sessao, linhasDaLista(codigo), casa);
  }
  if (escolha?.startsWith(ID.compraAviso)) {
    await enviarTexto(sessao.waId, await pedirReposicao(sessao, escolha.slice(ID.compraAviso.length)));
    return { passo: "compra_lista", dados: sessao.dados };
  }
  if (escolha?.startsWith(ID.compraTamanho)) {
    const [modelo, tam, qtd] = escolha.slice(ID.compraTamanho.length).split(".");
    const tamanho = TAMANHOS.find(t => t === tam);
    const qty = Number(qtd);
    if ((!getCatalogItem(modelo) && !ehKit(modelo)) || !tamanho || !Number.isInteger(qty) || qty < 1 || qty > QTD_MAX) {
      return iniciarCompra(sessao);
    }
    return oferecerLista(sessao, listaDoModelo(modelo, tamanho, qty));
  }

  const t = textoLimpo(texto);
  const anterior = dadoTexto(sessao.dados, "codigo");
  const casa = /\b(?:entrega em casa|entregam|receber em casa|valor do frete|frete)\b/.test(t);
  if (sessao.passo === "compra_lista" && anterior && casa && !detectarModelo(escolha, texto) && !/\bkit\b/.test(t)) {
    return oferecerLista(sessao, linhasDaLista(anterior), true);
  }
  if (sessao.passo === "compra_lista" && anterior &&
    (escolha === ID.compraSite || /^(?:e )?(?:(?:para|pra) )?(?:hoje|agora|amanha|tem ainda|posso pegar hoje|posso buscar hoje)[?! .]*$/.test(t))) {
    return oferecerLista(sessao, linhasDaLista(anterior), sessao.dados.casa === true);
  }
  if (!escolha && sessao.passo === "compra_lista" && anterior &&
      /\b(?:separa(?:r|m|cao)?|guardar|retirar na loja|retirada na loja)\b/.test(t) &&
      !detectarModelo(null, texto) && !/\b(?:kit|camisetas?|camisas?)\b/.test(t)) {
    return oferecerLista(sessao, linhasDaLista(anterior));
  }
  if (escolha === ID.compraSite) {
    await enviarTexto(sessao.waId, "Monte sua lista e confira os tamanhos aqui.\n" + urlSite("/comprar"));
    return { passo: "compra_peca", dados: {} };
  }
  if (!escolha && !casa && /\b(?:endereco da loja|onde (?:fica|e) a loja|como chegar|precis[oa] marcar|agendar|horario marcado)\b/.test(t)) {
    await enviarTexto(sessao.waId, `Será um prazer receber você! Pode vir direto, sem marcar horário.\n${SITE.enderecoLoja}.`);
    return { passo: sessao.passo, dados: sessao.dados };
  }

  const { tamanho, quantidade } = medidas(t);
  let modelo = detectarModelo(escolha, texto);
  let qty = quantidade ?? 1;
  const querKit = escolha === ID.compraKit || escolha === "compra.saia" || escolha === "compra.bermuda" || /\bkit\b/.test(t) ||
    (sessao.passo === "compra_kit" && (modelo === "short-saia" || modelo === "bermuda"));

  if (querKit) {
    const tam = tamanho ?? (sessao.passo === "compra_kit"
      ? TAMANHOS.find(t => t === sessao.dados.tamanho) : undefined);
    const saia = escolha === "compra.saia" || /\b(saias?|feminino)\b/.test(t);
    const bermuda = escolha === "compra.bermuda" || /\b(bermudas?|masculino)\b/.test(t);
    if (saia === bermuda) {
      await enviarBotoes(sessao.waId, "Qual kit você prefere?", [
        { id: "compra.bermuda", titulo: "Com bermuda" },
        { id: "compra.saia", titulo: "Com short-saia" },
      ]);
      return { passo: "compra_kit", dados: { tamanho: tam ?? null } };
    }
    const kit = saia ? KIT_SAIA : KIT_BERMUDA;
    const ajustes = kitComAjustes(t, kit);
    if (ajustes) return oferecerLista(sessao, ajustes, casa);
    if (!tam) return mostrarTamanhos(sessao, kit, 1);
    return oferecerLista(sessao, listaDoModelo(kit, tam, 1), casa);
  }

  const varias = t.split(/[,;+]|\be\b/).flatMap(parte => {
    const itemId = detectarModelo(null, parte);
    if (!itemId) return [];
    const { tamanho, quantidade } = medidas(parte);
    return [{ itemId, tamanho, qty: quantidade ?? 1 }];
  });
  if (varias.length > 1) {
    const completas = varias.flatMap(l => l.tamanho ? [{ ...l, tamanho: l.tamanho }] : []);
    if (completas.length === varias.length && codigoDaLista(completas)) return oferecerLista(sessao, completas, casa);
    await enviarTexto(sessao.waId, "Vamos conferir as peças uma de cada vez? Escreva o modelo e o tamanho, como *bermuda 8*, ou monte a lista completa em " + urlSite("/comprar"));
    return { passo: "compra_peca", dados: {} };
  }

  if (!modelo && /\b(?:camisetas?|camisas?)\b/.test(t)) {
    await enviarBotoes(sessao.waId, "Você procura camiseta de manga curta ou longa?", [
      { id: ID.pecaPrefixo + "camiseta-manga-curta", titulo: "Manga curta" },
      { id: ID.pecaPrefixo + "camiseta-manga-longa", titulo: "Manga longa" },
    ]);
    return { passo: "compra_manga", dados: { tamanho: tamanho ?? null, qty } };
  }
  if (sessao.passo === "compra_manga" && !modelo && /^(curta|longa)[. !]*$/.test(t)) {
    modelo = t.startsWith("curta") ? "camiseta-manga-curta" : "camiseta-manga-longa";
  }
  if (!modelo && tamanho && /^(?:e )?(?:tam(?:anho)?\.? )?\w+[.!? ]*$/.test(t)) {
    if (sessao.passo === "compra_vitrine") {
      modelo = dadoTexto(sessao.dados, "modelo");
      qty = Number(sessao.dados.qty ?? 1);
    } else if (sessao.passo === "compra_lista") {
      const itens = linhasDaLista(anterior);
      if (itens.length === 1) return oferecerLista(sessao, [{ ...itens[0], tamanho }], sessao.dados.casa === true);
    }
  }
  if (!modelo || (!getCatalogItem(modelo) && !ehKit(modelo))) return null;
  const manga = modelo.startsWith("camiseta-") && sessao.passo === "compra_manga";
  const tam = tamanho ?? (manga ? TAMANHOS.find(t => t === sessao.dados.tamanho) : undefined);
  if (manga && !quantidade) qty = Number(sessao.dados.qty ?? 1);
  if (!tam) return mostrarTamanhos(sessao, modelo, qty);
  return oferecerLista(sessao, listaDoModelo(modelo, tam, qty), casa);
}
