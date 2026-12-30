/** Fatos publicados pela Prefeitura. A página do voucher e o atendimento usam estes dados. */

export const CONSULTA_OFICIAL = "2026-12-30";
export const CONSULTA_OFICIAL_LABEL = "30 de dezembro de 2026";

export const COMPRAS_VOUCHER = "2027-01-15";
export const COMPRAS_VOUCHER_LABEL = "15 de janeiro de 2027";

export const APLICATIVO_VOUCHER = "CIJUN Benefícios";

export const VALOR_KIT_FEMININO = "R$ 357,69";
export const VALOR_KIT_MASCULINO = "R$ 348,19";

export const ESTUDANTES_PREVISTOS = "28.250";

export const PAGINA_KIT_ESCOLAR = "https://jundiai.sp.gov.br/kitescolar/";

export const NOTICIA_LANCAMENTO =
  "https://jundiai.sp.gov.br/noticias/2026/12/05/jundiai-lanca-programa-de-voucher-para-uniformes-escolares-com-investimento-de-r-10-milhoes-e-liberdade-de-escolha-para-as-familias/";

export const SUPORTE_APLICATIVO = {
  empresa: "Personal Net",
  telefone: "0800 003 8400",
  horario: "segunda a sexta, das 7h30 às 19h",
} as const;

export const FONTES_OFICIAIS = [
  {
    titulo: "Kit Escolar — página oficial do benefício",
    href: PAGINA_KIT_ESCOLAR,
  },
  {
    titulo: "Prefeitura explica a escolha das peças e o uso do QR Code — 17/12/2026",
    href: "https://jundiai.sp.gov.br/noticias/2026/12/17/uniformes-escolares-familias-do-geva-conhecem-novo-modelo-e-destacam-autonomia-na-compra/",
  },
  {
    titulo: "Prefeitura lança o programa de voucher — 05/12/2026",
    href: NOTICIA_LANCAMENTO,
  },
  {
    titulo: "Prefeitura prepara voucher para uniformes escolares em 2027 — 26/08/2026",
    href: "https://jundiai.sp.gov.br/noticias/2026/08/26/prefeitura-prepara-voucher-para-uniformes-escolares-em-2027-e-se-reunira-com-confeccoes/",
  },
  {
    titulo: "Educação orienta diretoras sobre o funcionamento do voucher — 23/09/2026",
    href: "https://jundiai.sp.gov.br/noticias/2026/09/23/educacao-reune-diretoras-para-orientar-sobre-funcionamento-do-voucher-dos-uniformes-escolares/",
  },
  {
    titulo: "Prefeitura apresenta avanço do credenciamento — 26/10/2026",
    href: "https://jundiai.sp.gov.br/noticias/2026/10/26/prefeitura-apresenta-linha-de-credito-do-banco-do-povo-para-confeccoes-que-produzirao-uniformes-escolares-em-jundiai/",
  },
] as const;

/** Parágrafo usado pelo atendimento. Só o que a Prefeitura publicou. */
export function fatosOficiais() {
  return [
    `Fatos oficiais do voucher, consultados em ${CONSULTA_OFICIAL_LABEL}:`,
    `A Prefeitura de Jundiaí lançou o programa de voucher do uniforme escolar de 2027. As compras nas lojas credenciadas começam em ${COMPRAS_VOUCHER_LABEL}. O crédito fica no aplicativo ${APLICATIVO_VOUCHER}, nas lojas Android e Apple. No primeiro acesso, o responsável informa o CPF. Se houver mais de um aluno, um único acesso mostra todos. A compra na loja usa QR Code. O valor não cai na conta da família.`,
    `Valores por estudante: kit feminino ${VALOR_KIT_FEMININO} e kit masculino ${VALOR_KIT_MASCULINO}. A família monta as peças dentro desse valor e das peças aprovadas pela Secretaria Municipal de Educação. O kit sugerido tem 2 camisetas de manga curta, 1 de manga longa, 1 blusa de agasalho, 1 calça de agasalho e 1 short-saia ou 1 bermuda.`,
    `O programa prevê cerca de ${ESTUDANTES_PREVISTOS} estudantes da Educação Infantil II e do Ensino Fundamental I da rede municipal, matriculados para 2027. A elegibilidade de cada criança segue a Prefeitura.`,
    `Dúvidas para baixar ou usar o aplicativo: ${SUPORTE_APLICATIVO.empresa}, ${SUPORTE_APLICATIVO.telefone}, ${SUPORTE_APLICATIVO.horario}. Página oficial: ${PAGINA_KIT_ESCOLAR}.`,
  ].join(" ");
}
