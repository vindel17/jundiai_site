import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conferirCanal } from "./graph";

const consulta = vi.fn();
const site = "https://loja.example";
beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "teste-privado");
  vi.stubGlobal("fetch", consulta);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each([[site, "site"], ["https://uniforme-jundiai.onrender.com", "Render"]])(
  "valida %s por leitura sem chamar o envio ou registrar o telefone", async (destino, nome) => {
  consulta.mockResolvedValueOnce(Response.json({
    display_phone_number: "+55 11 8123-4567", status: "CONNECTED",
    webhook_configuration: { application: destino + "/api/whatsapp/webhook" },
  }));
  const resultado = await conferirCanal("5511981234567", site);
  expect(resultado).toContain("CONNECTED");
  expect(resultado).toContain(`Webhook: confere (${nome})`);
  expect(resultado).not.toMatch(/8123|teste-privado/);
  const [url, opcoes] = consulta.mock.calls[0];
  expect(url.pathname).toMatch(/\/123$/);
  expect(url.href).not.toContain("teste-privado");
  expect(opcoes.method ?? "GET").toBe("GET");
  expect(consulta).toHaveBeenCalledOnce();
});

it("detecta quando o telefone usa outro destino e omite dados da URL", async () => {
  consulta.mockResolvedValueOnce(Response.json({
    display_phone_number: "+55 11 8123-4567", status: "DISCONNECTED",
    webhook_configuration: { application: site + "/api/whatsapp/webhook", phone_number: site + "/outro?privado" },
  }));
  const resultado = await conferirCanal("5511981234567", site);
  expect(resultado).toContain("DISCONNECTED");
  expect(resultado).toContain("conferir destino");
  expect(resultado).not.toContain("privado");
});

it("informa apenas o status e o código se a Meta recusar acesso", async () => {
  consulta.mockResolvedValueOnce(Response.json({ error: { code: 190, message: "privado" } }, { status: 401 }));
  expect(await conferirCanal(null, site)).toBe("Consulta à Meta recusada (HTTP 401, código 190).");
  expect(consulta).toHaveBeenCalledOnce();
});

it("repete apenas a leitura depois de erros transitórios", async () => {
  vi.useFakeTimers();
  consulta.mockRejectedValueOnce(new Error("rede"))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(Response.json({ display_phone_number: "551181234567", status: "CONNECTED" }));
  const diagnostico = conferirCanal("5511981234567", site);
  await vi.runAllTimersAsync();
  expect(await diagnostico).toContain("CONNECTED");
  expect(consulta).toHaveBeenCalledTimes(3);
});
