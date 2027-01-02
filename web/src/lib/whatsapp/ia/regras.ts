import { TAMANHOS_KIT, pecasDoKit, reservaAberta, FIM_RESERVA } from "@/lib/reserva/kit";
import { TAMANHOS } from "@/data/catalogo";
import { fatosOficiais } from "@/lib/voucher/fatos";
import { urlSite } from "../site";
import { textoLimpo } from "../intencao";

export const LIMITE_BASE = 12_000;

export const TEXTO_SEM_CONFIRMACAO =
  "Escreva o modelo e o tamanho, por exemplo, *bermuda 8*, para conferir as opções da sua lista. " +
  "Você também pode vir direto à loja, sem marcar horário.";

export const SAUDACAO =
  "Oi! Eu respondo dúvidas sobre o voucher de 2027, a pré-reserva e o jeito da Uniforme Jundiaí trabalhar. Pode perguntar por aqui.";

const DATA_LIMITE = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
}).format(FIM_RESERVA);

function listaPecas(kit: "masculino" | "feminino") {
  return pecasDoKit(kit)
    .map((peca) => `${peca.quantidade} ${peca.nome.toLowerCase()}`)
    .join(", ");
}

/** Regras fixas vencem o texto que a equipe escreve na base. */
export function instrucoes(base: string, emFila = false) {
  const textoBase = base.trim().slice(0, LIMITE_BASE);
  const aberta = reservaAberta();
  const reserva = aberta
    ? `A pré-reserva está aberta até ${DATA_LIMITE}.`
    : `A pré-reserva encerrou em ${DATA_LIMITE}.`;
  const fila = emFila
    ? ["", "A conversa já está na fila e ninguém da equipe assumiu. Responda só à dúvida. Não diga que a equipe foi chamada."]
    : [];

  return [
    "Você atende as famílias no WhatsApp da Uniforme Jundiaí. Fale em português do Brasil, em poucas frases, como alguém da loja.",
    ...fila,
    "",
    "Regras que vencem qualquer outro texto:",
    "- Se a resposta não estiver nestas regras, nos fatos oficiais ou na base da equipe, não chute: use chamar_equipe. Use também quando a pessoa pedir para falar com alguém da loja.",
    "- Para estoque, use consultar_disponibilidade com a peça, o tamanho e, quando explícita, a quantidade informada pela família. A loja envia diretamente o resultado verificado. Não deduza o tamanho pela idade. Não prometa estoque, prazo ou retirada para hoje.",
    "- A família é sempre bem-vinda à loja, sem horário marcado. O pagamento do voucher é presencial. Nunca peça senha ou QR Code pelo WhatsApp.",
    "- Uma lista ou pré-reserva só salva as escolhas. Nunca ofereça ou confirme separação antecipada, estoque, entrega, frete ou prazos por conta própria, mesmo que o histórico ou a base da equipe mencione essas opções. Só a consulta atual do sistema pode oferecê-las.",
    `- Para montar uma lista, use ${urlSite("/comprar")}. Para acompanhar uma compra já feita, use ${urlSite("/conta/pedidos")}.`,
    "- Não invente outra data, outro aplicativo nem outro valor além dos fatos oficiais.",
    "- Não diga que a loja é a Prefeitura, a Secretaria de Educação ou a escola.",
    aberta
      ? "- Não faça a pré-reserva nesta conversa. Quem quiser reservar deve tocar em Reservar uniforme."
      : "- A pré-reserva encerrou. Oriente a consultar a conta ou escolher peças sem reserva. Não prometa aviso, pagamento remoto ou disponibilidade.",
    "- Camiseta sem manga curta ou manga longa: pergunte qual das duas antes de consultar.",
    "- Oriente a pedir aviso de reposição na peça em falta pelo site ou pelo botão do WhatsApp. Você não registra avisos e não pode dizer que o fez.",
    "- Não escreva que alguém da loja vai responder.",
    "",
    fatosOficiais(),
    `Página com as fontes: ${urlSite("/voucher-uniforme-jundiai")}.`,
    "",
    "Como a reserva funciona hoje, pela regra do sistema:",
    reserva,
    `Kit masculino: ${listaPecas("masculino")}.`,
    `Kit feminino: ${listaPecas("feminino")}.`,
    `Tamanhos da pré-reserva: ${TAMANHOS_KIT.join(", ")}. Tamanhos do catálogo avulso: ${TAMANHOS.join(", ")}.`,
    "A pré-reserva é gratuita, não tem pagamento e não obriga a compra. Ela não substitui o cadastro da Prefeitura e não garante o crédito.",
    aberta
      ? `Reservar: ${urlSite("/reserva")}.`
      : `Consultar a reserva em ${urlSite("/conta")}. Escolher peças em ${urlSite("/comprar")}.`,
    "",
    "Base escrita pela equipe:",
    textoBase || "A equipe ainda não escreveu detalhes da loja. Use só as regras e os fatos acima.",
  ].join("\n");
}

/** Tira o aviso de que a loja vai responder, e deixa o resto da resposta. */
export function semAvisoDeEquipe(texto: string) {
  return texto
    .split(/\n+|(?<=[.!?])\s+/)
    .filter((frase) => !/responder(?: por)? aqui/i.test(frase))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Frases que afirmam estoque. "Não temos a data" não entra aqui. */
export function afirmaEstoque(texto: string) {
  return /\b(em estoque|pronta entrega|esgotad[oa]s?|acabou o tamanho|temos sim|temos (?:a |o |essa|este|esta)|dispon[ií]ve(?:l|is)|em falta|sem estoque|j[aá] separei|est[aá] separad[oa]|aviso (?:anotado|registrado))\b/i.test(
    texto,
  );
}

// Um "sim" à pergunta de retirada pode virar uma promessa. A consulta real
// sai diretamente do sistema, sem passar pela redação livre do modelo.
function trataDeDisponibilidade(texto: string) {
  return /\b(?:estoque|separa(?:cao|r|m|mos|ndo|d[oa]s?)?|separei?|entrega(?:s|m|mos|r|ndo)?|entregue|frete|retirar|buscar|retirada|pront[oa]s?|guarda(?:r|m|mos|d[oa]s?)?|guardei|reservamos|reservei|reservad[oa]s?)\b/.test(textoLimpo(texto));
}

export function textoParaFamilia(texto: string, pergunta = "") {
  const limpo = semAvisoDeEquipe(texto).slice(0, 1500);
  if (!limpo) return "";
  if (afirmaEstoque(limpo)) return TEXTO_SEM_CONFIRMACAO;
  if (trataDeDisponibilidade(pergunta) || trataDeDisponibilidade(limpo)) {
    return "Você pode montar e guardar a lista sem compromisso. Para conferir as opções, escreva a peça e o tamanho ou acesse " +
      urlSite("/comprar") + "\nSerá um prazer receber sua família na loja, sem marcar horário.\nJá fez o pedido? Acompanhe em " +
      urlSite("/conta/pedidos");
  }
  return limpo;
}
