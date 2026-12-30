import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { MENSAGEM_AJUDA, MENSAGEM_SEPARAR } from "@/lib/constants";

export const ID = {
  menuComprar: "menu.comprar",
  menuPedido: "menu.pedido",
  compraKit: "compra.kit",
  compraAviso: "compra.aviso.",
  compraTamanho: "compra.tamanho.",
  compraCasa: "compra.casa.",
  compraLoja: "compra.loja.",
  menuBeneficios: "menu.beneficios",
  menuReservar: "menu.reservar",
  menuMinhasReservas: "menu.minhas_reservas",
  menuAtendente: "menu.atendente",
  iaPessoa: "ia.pessoa",
  pecaPrefixo: "peca.",
  tamPrefixo: "tam.",
  compraSite: "compra.site",
  compraOutra: "compra.outra",
} as const;

export function textoLimpo(entrada: string) {
  return entrada
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Casos que precisam ser conferidos por quem tem acesso ao pagamento ou à troca. */
export function precisaConferencia(texto: string) {
  const t = textoLimpo(texto);
  if (/\b(ja paguei|ja foi pago|paguei|debitou|debitado|cobrou duas vezes|cobranca duplicada|pagamento (?:em duplicidade|duplicado|incerto))\b/.test(t)
    || /\b(?:conferir|combinar) o pagamento do pedido\b/.test(t)) return "pagamento";
  if (/\b(?:troca|trocar)\b.*\bpedido\s+#?[a-f0-9-]+\b/.test(t)) return "troca";
  return null;
}

export function assuntoPedido(escolha: string | null, texto: string) {
  if (escolha === ID.menuPedido) return "pedido";
  if (escolha) return null;
  const t = textoLimpo(texto);
  if (/\b(troca|trocar|trocas|devolver|devolucao)\b/.test(t)) return "troca";
  if (/\b(?:pagamento|como (?:faco (?:para|pra) )?pagar|posso pagar|pagar com (?:o )?voucher|qr code)\b/.test(t)) {
    return "pagamento";
  }
  if (/\b(?:meus? pedidos?|andamento|rastrear|rastreio|pedido #|pront[oa]s? para retirar|ja (?:esta|ficou) pront[oa]|ja posso (?:buscar|retirar))\b/.test(t)
    && !/\b(?:montar|fazer|finalizar|criar) (?:o )?meu pedido\b/.test(t)) return "pedido";
  return null;
}

/** Textos prontos dos botões do site. Quem chega por eles vê o menu, não a IA. */
const DO_SITE = new Set([
  MENSAGEM_AJUDA, MENSAGEM_SEPARAR, "Quero separar o uniforme do meu filho",
].map(textoLimpo));

export function querMenu(escolha: string | null, texto: string) {
  if (escolha === "menu" || escolha === "voltar") return true;
  const t = textoLimpo(texto);
  return DO_SITE.has(t)
    || /^(oi+|ola+|hey|eae|e ai|menu|inicio|voltar|bom dia|boa tarde|boa noite|oi,?\s*tudo bem)[\s.!?]*$/.test(t);
}

/** Só o nome de uma opção do menu. Pergunta que cita essas palavras fica com a IA. */
export function comandoDeMenu(texto: string) {
  return /^(comprar|quero comprar|montar (?:meu )?pedido|(?:ver )?(?:meus )?beneficios|placar)[.!?]*$/.test(
    textoLimpo(texto),
  );
}

const PEDIDO_DE_PESSOA = [
  /^(?:humano|atendimento humano|uma pessoa|pessoa|atendente,? por favor)[.!?]*$/,
  /\batendente humano\b/,
  /\bfalar com (?:(?:um|uma|o|a) )?(?:humano|pessoa|alguem|equipe|vendedor|vendedora|voces|loja)\b/,
  /\balguem ai\b/,
  /\bme atende(?:m)? alguem\b/,
  /\bajuda de uma pessoa\b/,
];

/** Pedido explícito de uma pessoa: vai direto para a fila da equipe. */
export function pediuPessoa(escolha: string | null, texto: string) {
  if (escolha === ID.iaPessoa) return true;
  if (escolha) return false;
  const limpo = textoLimpo(texto);
  return PEDIDO_DE_PESSOA.some((pedido) => pedido.test(limpo));
}

/** Pedido genérico de atendimento abre o Haiku, igual ao botão do menu. */
export function escolheuIa(escolha: string | null, texto: string) {
  if (escolha === ID.menuAtendente) return true;
  if (escolha || pediuPessoa(null, texto)) return false;
  const limpo = textoLimpo(texto);
  return /^(atendente|atendimento)[.!?]*$/.test(limpo)
    || /\bfalar com (?:(?:um|uma|o|a) )?atendente\b/.test(limpo);
}

export function escolheuComprar(escolha: string | null, texto: string) {
  if (escolha === ID.menuComprar || escolha === ID.compraSite) return true;
  const t = textoLimpo(texto);
  return (
    t === "comprar" ||
    t.startsWith("comprar ") ||
    t.startsWith("quero comprar") ||
    /\b(?:consultar estoque|ver estoque|pecas? avulsas?|so falta uma peca|consultar disponibilidade)\b/.test(t) ||
    t.includes("uniforme novo") ||
    t.includes("montar pedido") ||
    t.includes("montar meu pedido")
  );
}

export function escolheuReservar(escolha: string | null, texto: string) {
  if (escolha === ID.menuReservar) return true;
  const t = textoLimpo(texto);
  return t === "reservar" || t.startsWith("quero reservar") || t.startsWith("reservar uniforme")
    || querContinuarReserva(texto);
}

export function querContinuarReserva(texto: string) {
  return /^continuar (?:a |minha )?(?:pre-)?reserva[.!?]*$/.test(textoLimpo(texto));
}

export function escolheuMinhasReservas(escolha: string | null, texto: string) {
  if (escolha === ID.menuMinhasReservas) return true;
  const t = textoLimpo(texto);
  return /^(ver )?(minhas? reservas?|minha pre-?reserva)$/.test(t) || t.startsWith("ver minha reserva");
}

export function escolheuBeneficios(escolha: string | null, texto: string) {
  if (escolha === ID.menuBeneficios) return true;
  const t = textoLimpo(texto);
  return t.includes("beneficio") || t.includes("placar") || t.includes("recompensa");
}

/** Resolve peça pelo id do botão, pelo id do catálogo ou por apelido. */
export function detectarModelo(escolha: string | null, texto: string): string | null {
  if (escolha?.startsWith(ID.pecaPrefixo)) {
    const id = escolha.slice(ID.pecaPrefixo.length);
    return CATALOGO.some((item) => item.id === id) ? id : null;
  }
  if (escolha && CATALOGO.some((item) => item.id === escolha)) return escolha;

  const t = textoLimpo(texto);
  if (!t) return null;

  const direto = CATALOGO.find((item) => textoLimpo(item.name) === t);
  if (direto) return direto.id;

  if (/\b(?:cami(?:seta)?s?|camisas?|mangas?)\b/.test(t) && t.includes("longa")) {
    return "camiseta-manga-longa";
  }
  if (/\b(?:cami(?:seta)?s?|camisas?|mangas?)\b/.test(t) && t.includes("curta")) {
    return "camiseta-manga-curta";
  }
  if (/\b(shorts?[\s-]?saias?|saias?)\b/.test(t)) return "short-saia";
  if (/\b(bermudas?|shorts?)\b/.test(t)) return "bermuda";
  if (/\b(blusas?|agasalhos?|casacos?|blusao)\b/.test(t)) return "blusa";
  if (/\bcalcas?\b/.test(t)) return "calca";
  return null;
}

export function detectarTamanho(escolha: string | null, texto: string): string | null {
  if (escolha?.startsWith(ID.tamPrefixo)) {
    const tam = escolha.slice(ID.tamPrefixo.length);
    return (TAMANHOS as readonly string[]).includes(tam) ? tam : null;
  }
  const t = textoLimpo(texto).replace(/^tam(anho)?\s*/, "");
  const soNumero = t.replace(/\D/g, "");
  if ((TAMANHOS as readonly string[]).includes(soNumero)) return soNumero;
  return null;
}
