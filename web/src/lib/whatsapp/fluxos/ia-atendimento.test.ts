import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWhatsAppPedidoMessage } from "@/lib/pedido-state";
import { lerSelecao } from "@/lib/pontos/carrinho";
import { TEXTO_FILA } from "@/lib/whatsapp/atendimento";
import { comandoDeMenu, escolheuIa, pediuPessoa } from "@/lib/whatsapp/intencao";
import { TEXTO_SEM_CONFIRMACAO } from "@/lib/whatsapp/ia/regras";

type Enviada = { tipo: string; texto: string; opcoes: { id: string; titulo: string }[] };
type Executar = (nome: string, entrada: Record<string, unknown>) => Promise<string>;

const simulado = vi.hoisted(() => ({
  enviadas: [] as Enviada[],
  conversas: new Map<string, { passo: string; dados: Record<string, unknown> }>(),
  fila: "nenhuma" as "nenhuma" | "aberta" | "assumida",
  pediuPessoa: false,
  completar: vi.fn(),
  abrirFila: vi.fn(),
  respostasBot: [] as string[],
  avisos: [] as string[],
  rede: vi.fn(),
  separacao: vi.fn(),
  perfil: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/pontos/dados", () => ({
  rede: simulado.rede,
  consultarSeparacaoLoja: simulado.separacao,
}));
vi.mock("@/lib/supabase/admin", () => ({
  adminConfigurado: () => false,
  createSupabaseAdminClient: () => ({ rpc: simulado.rpc }),
}));

vi.mock("@/lib/whatsapp/enviar", () => ({
  enviarTexto: async (_destino: string, texto: string) => {
    simulado.enviadas.push({ tipo: "texto", texto, opcoes: [] });
  },
  enviarBotoes: async (_destino: string, texto: string, botoes: Enviada["opcoes"]) => {
    expect(texto.length).toBeLessThanOrEqual(1024);
    expect(botoes.every((botao) => botao.titulo.length <= 20)).toBe(true);
    simulado.enviadas.push({ tipo: "botoes", texto, opcoes: botoes });
  },
  enviarLista: async (_destino: string, texto: string, _botao: string, itens: Enviada["opcoes"]) => {
    simulado.enviadas.push({ tipo: "lista", texto, opcoes: itens });
  },
  enviarImagem: async () => undefined,
  enviarTemplate: async () => undefined,
}));

vi.mock("@/lib/whatsapp/conversa", () => ({
  carregarConversa: async (waId: string) => ({
    waId,
    perfilId: null,
    ...(simulado.conversas.get(waId) ?? { passo: "inicio", dados: {} }),
  }),
  salvarConversa: async (waId: string, patch: { passo: string; dados: Record<string, unknown> }) => {
    simulado.conversas.set(waId, patch);
  },
}));

vi.mock("@/lib/whatsapp/atendimento", () => ({
  TEXTO_FILA:
    "Sua conversa entrou na fila da equipe. Pode deixar sua dúvida por aqui. Se você estava reservando, suas escolhas continuam salvas.",
  registrarEntrada: async (_entrada: unknown, pediuPessoa: boolean) => {
    simulado.pediuPessoa = pediuPessoa;
    if (simulado.fila === "assumida") return "humano";
    if (simulado.fila === "aberta") return "fila";
    if (!pediuPessoa) return "bot";
    simulado.fila = "aberta";
    return "novo";
  },
  abrirFila: async (...args: unknown[]) => {
    simulado.fila = "aberta";
    return simulado.abrirFila(...args);
  },
  registrarRespostaBot: async (_waId: string, texto: string) => {
    simulado.respostasBot.push(texto);
  },
}));

vi.mock("@/lib/whatsapp/identidade", () => ({ perfilPorWaId: simulado.perfil }));
vi.mock("@/lib/whatsapp/fila-aviso", () => ({
  avisarFila: async (_waId: string, texto: string) => {
    simulado.avisos.push(texto);
  },
}));
vi.mock("@/lib/whatsapp/ia/base", () => ({
  lerBaseBot: async () => ({
    texto: "Retirada na loja, de segunda a sexta.",
    atualizadoEm: null,
    autor: "",
  }),
}));
vi.mock("@/lib/whatsapp/ia/claude", () => ({
  completar: (...args: unknown[]) => simulado.completar(...args),
}));

const { processarEntrada } = await import("@/lib/whatsapp/agente");

const WA = "5511999999999";
let contador = 0;

async function enviar(entrada: { texto?: string; escolha?: string }) {
  simulado.enviadas.length = 0;
  simulado.pediuPessoa = false;
  contador += 1;
  await processarEntrada({
    mensagemId: `ia${contador}`,
    waId: WA,
    nome: null,
    tipo: entrada.escolha ? "botao" : "texto",
    texto: entrada.texto ?? "",
    escolha: entrada.escolha ?? null,
    midiaId: null,
  });
  return [...simulado.enviadas];
}

const passo = () => simulado.conversas.get(WA)?.passo;

function sistemaDaChamada(indice = 0) {
  return simulado.completar.mock.calls[indice][0].sistema as string;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T12:00:00-03:00"));
  simulado.conversas.clear();
  simulado.fila = "nenhuma";
  simulado.respostasBot.length = 0;
  simulado.avisos.length = 0;
  simulado.completar.mockReset();
  simulado.rede.mockReset().mockResolvedValue({
    direto: true, erro: false, saldos: { "bermuda:8": 1, "blusa:8": 0, "blusa:10": 1, "camiseta-manga-curta:8": 2 },
  });
  simulado.separacao.mockReset().mockResolvedValue(true);
  simulado.perfil.mockReset().mockResolvedValue(null);
  simulado.rpc.mockReset().mockResolvedValue({ error: null });
  simulado.abrirFila.mockReset();
  simulado.abrirFila.mockResolvedValue("novo");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pedido de atendimento", () => {
  it("troca o atalho de reserva pelo de compra depois de dezembro", async () => {
    vi.setSystemTime(new Date("2027-01-02T12:00:00-03:00"));
    const inicio = await enviar({ escolha: "menu.atendente", texto: "Falar com atendente" });
    expect(inicio[0].opcoes.map((opcao) => opcao.id)).toEqual(["menu.comprar", "ia.pessoa"]);
    expect(inicio[0].texto).not.toContain("pré-reserva grátis");
  });

  it("separa pedido genérico de pedido por uma pessoa", () => {
    expect(escolheuIa(null, "atendente")).toBe(true);
    expect(escolheuIa(null, "Quero falar com um atendente")).toBe(true);
    expect(pediuPessoa(null, "quero falar com um atendente")).toBe(false);
    expect(pediuPessoa(null, "quero falar com uma pessoa")).toBe(true);
    expect(pediuPessoa(null, "humano")).toBe(true);
    expect(pediuPessoa("ia.pessoa", "Falar com pessoa")).toBe(true);
    expect(pediuPessoa("menu.atendente", "Falar com atendente")).toBe(false);
    for (const texto of [
      "Tem alguém aí?",
      "falar com vendedor",
      "atendente por favor",
      "quero falar com atendente humano",
      "quero falar com vocês",
      "preciso de ajuda de uma pessoa",
      "falar com a loja",
      "me atende alguém",
    ]) {
      expect(pediuPessoa(null, texto)).toBe(true);
      expect(escolheuIa(null, texto)).toBe(false);
    }
    expect(pediuPessoa(null, "A loja abre domingo?")).toBe(false);
    expect(pediuPessoa(null, "Quando sai o voucher?")).toBe(false);
  });

  it("manda pedido de pessoa em outras palavras para a fila, sem chamar a IA", async () => {
    for (const texto of ["Tem alguém aí?", "atendente por favor", "quero falar com atendente humano"]) {
      simulado.conversas.clear();
      simulado.fila = "nenhuma";
      simulado.completar.mockClear();
      expect((await enviar({ texto })).map((mensagem) => mensagem.texto)).toEqual([TEXTO_FILA]);
      expect(simulado.fila).toBe("aberta");
      expect(simulado.completar).not.toHaveBeenCalled();
    }
  });

  it("abre o Haiku pelo botão do menu e pelo texto genérico, sem chamar a fila", async () => {
    const botao = await enviar({ escolha: "menu.atendente", texto: "Falar com atendente" });
    expect(simulado.fila).toBe("nenhuma");
    expect(botao[0]?.opcoes.map((opcao) => opcao.id)).toEqual(["menu.reservar", "ia.pessoa"]);

    simulado.conversas.clear();
    const texto = await enviar({ texto: "quero falar com um atendente" });
    expect(simulado.fila).toBe("nenhuma");
    expect(texto[0]?.texto).toContain("pré-reserva");
    expect(simulado.conversas.get(WA)?.passo).toBe("ia_atendimento");
    expect(simulado.completar).not.toHaveBeenCalled();
  });

  it("manda para a IA a pergunta que o bot inicial não entende", async () => {
    simulado.completar.mockResolvedValueOnce({ texto: "A data ainda não foi confirmada.", consultou: false });
    const resposta = await enviar({ texto: "Quando sai o voucher?" });
    expect(resposta.map((mensagem) => mensagem.texto)).toEqual(["A data ainda não foi confirmada."]);
    expect(passo()).toBe("ia_atendimento");
    expect(simulado.fila).toBe("nenhuma");
  });

  it("mostra o menu para cumprimento, texto pronto do site e mensagem sem texto", async () => {
    for (const texto of [
      "oi",
      "Bom dia!",
      "boa tarde",
      "",
      "Olá! Quero ajuda com o uniforme escolar em Jundiaí.",
      "Quero fazer a pré-reserva do uniforme do meu filho",
      "Quero separar o uniforme do meu filho",
    ]) {
      simulado.conversas.clear();
      expect((await enviar({ texto }))[0]?.tipo).toBe("lista");
      expect(passo()).toBe("menu");
    }
    expect(simulado.completar).not.toHaveBeenCalled();
  });

  it("na IA, pergunta que cita benefício ou uniforme novo não muda de fluxo", async () => {
    await enviar({ texto: "atendente" });
    simulado.completar.mockResolvedValue({ texto: "É um programa da Prefeitura.", consultou: false });
    for (const texto of [
      "O voucher é um benefício da Prefeitura?",
      "Meu filho precisa de uniforme novo, como funciona o voucher?",
    ]) {
      expect((await enviar({ texto }))[0]?.texto).toBe("É um programa da Prefeitura.");
      expect(passo()).toBe("ia_atendimento");
    }
    expect(simulado.completar).toHaveBeenCalledTimes(2);

    expect(comandoDeMenu("Meus benefícios")).toBe(true);
    await enviar({ texto: "comprar" });
    expect(passo()).toBe("compra_peca");
    expect(simulado.completar).toHaveBeenCalledTimes(2);
  });
});

describe("atendimento por IA", () => {
  it.each([
    ["Vocês separam?", "Sim!"],
    ["Vocês entregam?", "Sim!"],
    ["Como vocês trabalham?", "Já separamos o uniforme e entregamos hoje."],
  ])("evita promessas da IA em %s", async (texto, resposta) => {
    await enviar({ texto: "atendente" });
    simulado.completar.mockResolvedValueOnce({ texto: resposta, consultou: false });
    const [mensagem] = await enviar({ texto });
    expect(mensagem.texto).not.toContain(resposta);
    expect(mensagem.texto).toContain("/comprar");
    expect(mensagem.texto).toContain("sem marcar horário");
  });

  it("responde com a base da loja e esconde afirmação de estoque", async () => {
    await enviar({ texto: "atendente" });
    simulado.completar.mockResolvedValueOnce({ texto: "A pré-reserva é gratuita.", consultou: false });
    const resposta = await enviar({ texto: "Como funciona a reserva?" });
    expect(sistemaDaChamada()).toContain("Retirada na loja, de segunda a sexta.");
    expect(resposta[0]?.texto).toBe("A pré-reserva é gratuita.");

    simulado.completar.mockResolvedValueOnce({ texto: "Temos sim a camiseta tamanho 8.", consultou: true });
    expect((await enviar({ texto: "Tem camiseta manga curta tamanho 8?" }))[0]?.texto).toBe(TEXTO_SEM_CONFIRMACAO);
  });

  it("chama a equipe quando o Haiku não sabe responder pela base", async () => {
    await enviar({ texto: "atendente" });
    simulado.completar.mockImplementationOnce(async ({ executar }: { executar: Executar }) => {
      await executar("chamar_equipe", { motivo: "horário de domingo" });
      return { texto: "Não tenho o horário de domingo. Alguém da loja vai responder por aqui.", consultou: false };
    });
    const resposta = await enviar({ texto: "A loja abre domingo?" });
    expect(simulado.abrirFila).toHaveBeenCalledOnce();
    expect(simulado.abrirFila.mock.calls[0][2]).toBe("A loja abre domingo?");
    expect(resposta[0]?.texto).toBe("Não tenho o horário de domingo.");
    expect(simulado.respostasBot).toEqual(["Não tenho o horário de domingo."]);
    expect(simulado.avisos).toEqual(["A loja abre domingo?"]);
  });

  it("continua respondendo na fila sem dono, sem repetir que a equipe foi chamada", async () => {
    expect((await enviar({ texto: "quero falar com uma pessoa" }))[0]?.texto).toBe(TEXTO_FILA);
    expect(simulado.avisos).toEqual(["quero falar com uma pessoa"]);
    expect(simulado.completar).not.toHaveBeenCalled();

    simulado.completar.mockResolvedValueOnce({ texto: "A pré-reserva é gratuita.", consultou: false });
    const resposta = await enviar({ texto: "Precisa pagar para reservar?" });
    expect(sistemaDaChamada()).toContain("Não diga que a equipe foi chamada");
    expect(resposta[0]?.texto).toBe("A pré-reserva é gratuita.");
    expect(simulado.respostasBot).toEqual(["A pré-reserva é gratuita."]);

    simulado.fila = "assumida";
    expect(await enviar({ texto: "oi" })).toEqual([]);
    expect(simulado.completar).toHaveBeenCalledOnce();
  });

  it("na fila sem dono, menu e reserva continuam funcionando", async () => {
    await enviar({ texto: "quero falar com uma pessoa" });

    expect((await enviar({ texto: "menu" }))[0]?.tipo).toBe("lista");
    await enviar({ escolha: "menu.reservar", texto: "Reservar uniforme" });
    expect(passo()).toMatch(/^reserva_/);
    expect(simulado.completar).not.toHaveBeenCalled();
    expect(simulado.fila).toBe("aberta");
  });

  it("na fila sem dono, repete o aviso só para quem pede uma pessoa de novo", async () => {
    await enviar({ texto: "quero falar com uma pessoa" });
    expect((await enviar({ escolha: "ia.pessoa", texto: "Falar com pessoa" })).map((m) => m.texto)).toEqual([TEXTO_FILA]);
    expect(simulado.completar).not.toHaveBeenCalled();

    simulado.completar.mockRejectedValue(new Error("rede"));
    expect(await enviar({ texto: "Qual o horário?" })).toEqual([]);
    expect(await enviar({ texto: "E no sábado?" })).toEqual([]);
    expect(simulado.abrirFila).not.toHaveBeenCalled();
    expect(simulado.avisos).toEqual(["quero falar com uma pessoa"]);
  });

  it("chama a equipe quando a IA falha", async () => {
    await enviar({ texto: "atendente" });
    simulado.completar.mockRejectedValueOnce(new Error("rede"));
    expect((await enviar({ texto: "Qual o horário?" }))[0]?.texto).toBe(TEXTO_FILA);
    expect(simulado.abrirFila).toHaveBeenCalledOnce();
    expect(simulado.avisos).toEqual(["Qual o horário?"]);
  });
});

describe("compra e atendimento com o estoque da loja", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2027-01-16T09:00:00-03:00"));
  });

  it("consulta por tamanho sem pedir cadastro, sem reter e sem prometer prazo", async () => {
    const [primeira] = await enviar({ texto: "Tem bermuda 8 para pegar hoje?" });
    expect(primeira.texto).toContain("Bermuda · tam. 8 · disponível");
    expect(primeira.texto).toContain("/comprar?itens=bermuda:8:1");
    expect(primeira.texto).toContain("peça a separação");
    expect(primeira.texto).toContain("sem marcar horário");
    expect(primeira.texto).not.toMatch(/hoje|reservad[oa]|está pront[oa]|agend/i);
    expect(simulado.completar).not.toHaveBeenCalled();
    expect(simulado.rpc).not.toHaveBeenCalled();

    expect(primeira.texto).toContain("1 no total");
    expect(primeira.texto).toContain("Estoque geral às 09:00");
    simulado.rede.mockResolvedValueOnce({ direto: true, saldos: { "bermuda:8": 0 } });
    const [segunda] = await enviar({ texto: "E para hoje?" });
    expect(segunda.texto).toContain("Bermuda · tam. 8 · em falta");
    expect(simulado.rede).toHaveBeenCalledTimes(2);
    expect(simulado.separacao).toHaveBeenCalledTimes(1);
    const semContagem = (await enviar({ texto: "E 16?" }))[0].texto;
    expect(semContagem).toContain("/comprar?itens=bermuda:16:1");
    expect(semContagem).toContain("em conferência");
    expect(semContagem).not.toContain("em falta");
  });

  it("distingue vaga na bancada, estoque da peça e atendimento presencial", async () => {
    simulado.separacao.mockResolvedValueOnce(false);
    const [pausa] = await enviar({ texto: "Bermuda 8" });
    expect(pausa.texto).toContain("disponível");
    expect(pausa.texto).toContain("separação antecipada está pausada");
    expect(pausa.texto).not.toContain("peça a separação");
    expect((await enviar({ texto: "Precisa agendar?" }))[0].texto).toContain("Pode vir direto");
    simulado.separacao.mockRejectedValueOnce(new Error("rede"));
    expect((await enviar({ texto: "Bermuda 8" }))[0].texto).toContain("Não consegui conferir a fila");
  });

  it("usa os botões de tamanho e não confunde idade com medida", async () => {
    const [escolha] = await enviar({ texto: "Preciso de bermuda para meu filho de 8 anos" });
    expect(escolha.texto).toContain("?peca=bermuda");
    expect(simulado.rede).not.toHaveBeenCalled();
    const tam = escolha.opcoes.find(o => o.titulo === "Tamanho 8");
    expect((await enviar({ escolha: tam?.id }))[0].texto).toContain("bermuda:8:1");

    const [camisa] = await enviar({ texto: "2 camisetas 8" });
    expect(camisa.texto).toContain("manga curta ou longa");
    const [duas] = await enviar({ escolha: camisa.opcoes[0].id });
    expect(duas.texto).toContain("camiseta-manga-curta:8:2");
    expect(duas.texto).toContain("81,66");
    expect((await enviar({ texto: "Tem 2 bermudas 8?" }))[0].texto).toContain("só 1 agora");
  });

  it("consulta o kit inteiro com uma leitura e abre o carrinho com seis peças", async () => {
    const [escolher] = await enviar({ texto: "Quero o kit completo tamanho 8" });
    const [kit] = await enviar({ escolha: escolher.opcoes[0].id, texto: escolher.opcoes[0].titulo });
    expect(kit.texto).toContain("348,19");
    expect(kit.texto).toContain("Blusa · tam. 8 · em falta");
    const itens = kit.texto.match(/comprar\?itens=(\S+)/)?.[1];
    expect(lerSelecao(itens)?.["camiseta-manga-curta"]).toEqual({ selected: true, tamanho: "8", qty: 2 });
    expect(simulado.rede).toHaveBeenCalledOnce();
  });

  it("aplica tamanhos diferentes e encaminha a lista para a equipe quando a família pede", async () => {
    const [kit] = await enviar({ texto: "Quero o kit com bermuda, tudo 8, só a blusa 10. Dá pra pegar hoje?" });
    expect(kit.texto).toContain("348,19");
    expect(kit.texto).toContain("Blusa · tam. 10 · disponível");
    expect(kit.texto).toContain("2 × Camiseta manga curta · tam. 8");
    const [itens] = await enviar({ texto: "Bermuda 8 e blusa 10" });
    expect(itens.texto).toContain("bermuda:8:1,blusa:10:1");
    const [fila] = await enviar({ escolha: "ia.pessoa", texto: "Falar com pessoa" });
    expect(fila.texto).toContain("Lista consultada · UJ1-B8-A10");
    expect(simulado.respostasBot).toContain(fila.texto);
  });

  it("reabre a mensagem real do site com recebimento em casa e sem expor dados", async () => {
    const texto = buildWhatsAppPedidoMessage({
      alunoNome: "Aluno confidencial", escola: "Escola particular", delivery: "entrega",
      lines: [{ itemId: "bermuda", tamanho: "8", qty: 1 }, { itemId: "blusa", tamanho: "10", qty: 1 }],
    });
    const [lista] = await enviar({ texto });
    expect(lista.texto).toContain("blusa:10:1,bermuda:8:1&receber=casa");
    expect(lista.texto).toContain("149,55");
    expect(lista.texto).toContain("Entrega grátis");
    expect(lista.texto).not.toMatch(/confidencial|particular|separação/i);
    expect(simulado.separacao).not.toHaveBeenCalled();
    expect(simulado.rede).toHaveBeenCalledOnce();
    expect((await enviar({ texto: "UJ1-B8-B10" }))[0].texto).toContain("Não consegui ler a lista");
  });

  it("permite comparar entrega e loja na mesma lista e informa como pagar", async () => {
    const [, acoes] = await enviar({ texto: "Bermuda tamanho 8" });
    const [entrega, trocar] = await enviar({ escolha: acoes.opcoes[0].id });
    expect(entrega.texto).toContain("10,00 por Pix");
    expect(entrega.texto).toContain("bermuda:8:1&receber=casa");
    expect(entrega.texto).toContain("voucher é presencial");
    expect((await enviar({ escolha: trocar.opcoes[0].id }))[0].texto).toContain("peça a separação");
    expect((await enviar({ texto: "Como pagar a bermuda 8 com o voucher?" }))[0].texto).toContain("CIJUN Benefícios");
    expect(simulado.separacao).toHaveBeenCalledTimes(2);
    expect(simulado.rpc).not.toHaveBeenCalled();
  });

  it("só inscreve em reposição após o botão de uma consulta elegível, usando a fila do site", async () => {
    simulado.perfil.mockResolvedValue("conta");
    const [, opcoes] = await enviar({ texto: "Tem blusa 8?" });
    const escolha = opcoes.opcoes.find(o => o.titulo === "Avisar reposição")?.id;
    expect(escolha).toBeTruthy();
    expect(simulado.rpc).not.toHaveBeenCalled();
    expect((await enviar({ escolha }))[0].texto).toContain("Anotei seu pedido");
    expect(simulado.rpc).toHaveBeenCalledWith("operar_ponto", {
      acao: "aviso", uid_atual: "conta", gestor: false, fone: WA,
      dados: { itemId: "blusa", tamanho: "8", sku: "blusa:8", peca: "Blusa" },
    });
    await enviar({ texto: "Bermuda 8" });
    await enviar({ escolha });
    expect(simulado.rpc).toHaveBeenCalledOnce();
  });

  it("mantém a lista útil quando o estoque da família ainda não foi liberado", async () => {
    simulado.rede.mockResolvedValue({ direto: false, saldos: { "bermuda:8": 40 } });
    for (const texto of ["Tem bermuda 8?", "Pode separar para mim?", "E o frete?"]) {
      const [resposta] = await enviar({ texto });
      expect(resposta.texto).toContain("/comprar?itens=bermuda:8:1");
      expect(resposta.texto).toContain("sem marcar horário");
      expect(resposta.texto).not.toMatch(/disponível|em falta|peça a separação|grátis|por Pix/);
    }
    expect(simulado.rede).toHaveBeenCalledWith("familia");
    expect(simulado.separacao).not.toHaveBeenCalled();
    expect(simulado.rpc).not.toHaveBeenCalled();
  });

  it("confere de novo a separação quando a família retoma uma lista", async () => {
    await enviar({ texto: "Bermuda 8" });
    simulado.separacao.mockResolvedValueOnce(false);
    const [resposta] = await enviar({ texto: "Pode separar para mim?" });
    expect(resposta.texto).toContain("separação antecipada está pausada");
    expect(resposta.texto).not.toContain("peça a separação");
    expect(simulado.rpc).not.toHaveBeenCalled();
  });

  it("não confirma disponibilidade antes da abertura, com estoque desativado ou em falha", async () => {
    simulado.rede.mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce({ direto: false, saldos: { "bermuda:8": 40 } });
    for (let vez = 0; vez < 2; vez++) {
      const [resposta] = await enviar({ texto: "Tem bermuda 8?" });
      expect(resposta.texto).toContain("Não consegui confirmar");
      expect(resposta.texto).not.toMatch(/disponível|em falta/);
    }
    vi.setSystemTime(new Date("2027-01-14T23:59:59-03:00"));
    expect((await enviar({ texto: "Tem bermuda 8?" }))[0].texto).toContain("15 de janeiro");
    expect(simulado.rede).toHaveBeenCalledTimes(2);
  });

  it("prioriza troca, acompanhamento, lista antiga e pagamento sobre o nome da peça", async () => {
    await enviar({ texto: "Bermuda" });
    expect((await enviar({ texto: "Preciso trocar uma bermuda 8" }))[0].texto).toContain("opção de troca");
    expect((await enviar({ texto: "Meu pedido de bermuda está pronto?" }))[0].texto).toContain("/conta/pedidos");
    expect((await enviar({ texto: "Olá! Quero finalizar meu pedido no Uniforme Jundiaí.\nBermuda 8" }))[0].texto)
      .toContain("Recebi sua lista");
    expect((await enviar({ texto: "Já paguei a bermuda 8" }))[0].texto).toContain("não pague de novo");
    expect(simulado.fila).toBe("aberta");
    expect(simulado.rede).not.toHaveBeenCalled();
    expect(simulado.completar).not.toHaveBeenCalled();
  });

  it("mantém a resposta da central mesmo quando o modelo inventa estoque", async () => {
    simulado.completar.mockImplementationOnce(async ({ executar }: { executar: Executar }) => {
      await executar("consultar_disponibilidade", { peca: "blusa", tamanho: "8" });
      return { texto: "Pode vir hoje, temos sim.", consultou: true };
    });
    const [resposta] = await enviar({ texto: "E a outra peça, vocês têm?" });
    expect(resposta.texto).toContain("Blusa · tam. 8 · em falta");
    expect(resposta.texto).not.toContain("temos sim");
  });
});
