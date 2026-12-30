/** Ponto único de acesso à Cloud API da Meta (OTP e agente usam este módulo). */

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";

export function credenciais() {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;

  if (!phoneNumberId || !token) {
    throw new Error(
      "WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_ACCESS_TOKEN são obrigatórios",
    );
  }

  return { phoneNumberId, token };
}

export function whatsappConfigurado(): boolean {
  return Boolean(
    process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN,
  );
}

/** Somente leitura. Nunca registrar número, credencial ou o corpo da resposta da Meta. */
export async function conferirCanal(numeroSite: string | null, origem: string) {
  const { phoneNumberId, token } = credenciais();
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}`);
  url.searchParams.set("fields", "display_phone_number,status,webhook_configuration");
  // Na inicialização a rede pode ainda não estar pronta. Só repetir a leitura,
  // nunca o envio de mensagens. Uma recusa de credencial não deve ser repetida.
  async function consultar(tentativa = 0): Promise<Response> {
    try {
      const resposta = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      });
      if (resposta.status < 500 || tentativa === 2) return resposta;
      await resposta.body?.cancel();
    } catch {
      if (tentativa === 2) throw new Error("Falha de conexão com a Meta");
    }
    await new Promise(resolve => setTimeout(resolve, tentativa === 0 ? 3000 : 10000));
    return consultar(tentativa + 1);
  }
  const r = await consultar();
  const dados = await r.json().catch(() => null);
  if (!dados) return `Resposta inesperada da Meta (HTTP ${r.status}).`;
  if (!r.ok) {
    const codigo = Number.isInteger(dados?.error?.code) ? dados.error.code : "indefinido";
    return `Consulta à Meta recusada (HTTP ${r.status}, código ${codigo}).`;
  }
  // A API pode devolver o celular brasileiro sem o nono dígito.
  const normalizar = (n: string) => n.replace(/\D/g, "").replace(/^(55\d{2})9(?=\d{8}$)/, "$1");
  if (!numeroSite || typeof dados.display_phone_number !== "string" ||
      normalizar(numeroSite) !== normalizar(dados.display_phone_number))
    return "Confira o número da loja nos links e na Meta.";
  const webhook = dados.webhook_configuration?.phone_number ||
    dados.webhook_configuration?.whatsapp_business_account || dados.webhook_configuration?.application;
  // O proxy mantém a URL do Render para os webhooks anteriores ao domínio próprio.
  const caminho = "/api/whatsapp/webhook";
  const destino = !webhook ? "não informado" :
    webhook === new URL(caminho, origem).href ? "confere (site)" :
    webhook === "https://uniforme-jundiai.onrender.com" + caminho ? "confere (Render)" :
    "conferir destino na Meta";
  // O estado do código de confirmação não representa a conexão do canal.
  const status = typeof dados.status === "string" && /^[A-Z_]{2,32}$/.test(dados.status)
    ? dados.status : "não informado";
  return `Meta: ${status}. Número do site confere. Webhook: ${destino}.`;
}

export class ErroRespostaWhatsApp extends Error {
  constructor(readonly status: number, detalhe: string) {
    super(`WhatsApp Cloud API ${status}: ${detalhe}`);
  }
}

export async function enviarMensagem(payload: Record<string, unknown>, signal?: AbortSignal) {
  const { phoneNumberId, token } = credenciais();

  const resposta = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
    },
  );

  if (!resposta.ok) {
    const detalhe = await resposta.text();
    throw new ErroRespostaWhatsApp(resposta.status, detalhe);
  }

  return resposta.json();
}
