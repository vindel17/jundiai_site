import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conferirCanal } from "./graph";

const consulta = vi.fn();
const site = "https://loja.example";
beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "teste-privado");
  vi.stubGlobal("fetch", consulta);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("confere o destino por leitura sem chamar o envio ou registrar o telefone", async () => {
  consulta.mockResolvedValueOnce(Response.json({
    display_phone_number: "+55 11 8123-4567", code_verification_status: "VERIFIED",
    webhook_configuration: { application: site + "/api/whatsapp/webhook" },
  }));
  const resultado = await conferirCanal("5511981234567", site);
  expect(resultado).toContain("verificado");
  expect(resultado).toContain("Webhook: confere");
  expect(resultado).not.toMatch(/8123|teste-privado/);
  const [url, opcoes] = consulta.mock.calls[0];
  expect(url.pathname).toMatch(/\/123$/);
  expect(url.href).not.toContain("teste-privado");
  expect(opcoes.method ?? "GET").toBe("GET");
  expect(consulta).toHaveBeenCalledOnce();
});

it("informa apenas o status e o código se a Meta recusar acesso", async () => {
  consulta.mockResolvedValueOnce(Response.json({ error: { code: 190, message: "privado" } }, { status: 401 }));
  expect(await conferirCanal(null, site)).toBe("Consulta à Meta recusada (HTTP 401, código 190).");
});
