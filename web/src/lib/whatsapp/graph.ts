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
  url.searchParams.set("fields", "display_phone_number,code_verification_status,webhook_configuration");
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  const dados = await r.json();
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
  const destino = !webhook ? "não informado" :
    webhook === new URL("/api/whatsapp/webhook", origem).href ? "confere" : "conferir destino na Meta";
  const verificacao = dados.code_verification_status === "VERIFIED" ? "verificado" : "verificação pendente";
  return `Meta conectada. Número do site confere (${verificacao}). Webhook: ${destino}.`;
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
