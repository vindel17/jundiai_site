import { afterEach, expect, it, vi } from "vitest";
import { enviarAvisos } from "./avisos";
const { mensagem, marcar } = vi.hoisted(() => ({
  mensagem: vi.fn(),
  marcar: vi.fn(),
}));
vi.mock("@/lib/whatsapp/enviar", () => ({ enviarTemplate: mensagem }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: async () => ({
      data: [
        {
          id: "1",
          telefone: "5511",
          venda: "abc",
          parametros: ["abc", "Loja", "Rua 1", "9-18", "CODIGO"],
        },
        { id: "2", telefone: "5522", venda: null, parametros: ["Blusa", "8"] },
        { id: "3", telefone: "5533", venda: "abcdefff", sacola: true, parametros: ["abcdefff", "Rua 1"] },
      ],
    }),
    from: () => ({
      update: () => ({
        eq: (_: string, id: string) => ({ throwOnError: () => marcar(id) }),
      }),
    }),
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("não envia o modelo de retirada já paga se faltar o modelo de sacola", async () => {
  vi.stubEnv("PONTOS_FILA_ATIVA", "1");
  vi.stubEnv("WHATSAPP_RETIRADA_TEMPLATE", "retirada");
  vi.stubEnv("WHATSAPP_ESTOQUE_TEMPLATE", "reposicao");
  vi.stubEnv("WHATSAPP_SACOLA_TEMPLATE", "");
  mensagem
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(Error("falha simulada"));
  expect(await enviarAvisos()).toBe(false);
  expect(mensagem).toHaveBeenCalledWith(
    "5511",
    "retirada",
    ["abc", "Loja", "Rua 1", "9-18", "CODIGO"],
    expect.anything(),
  );
  expect(mensagem).toHaveBeenCalledWith(
    "5522",
    "reposicao",
    ["Blusa", "8"],
    expect.anything(),
  );
  expect(marcar).toHaveBeenCalledTimes(1);
  expect(marcar).toHaveBeenCalledWith("1");
  expect(mensagem).toHaveBeenCalledTimes(2);
});

it("envia um aviso de sacola pronta com número curto e endereço, sem o código privado", async () => {
  vi.stubEnv("PONTOS_FILA_ATIVA", "1");
  vi.stubEnv("WHATSAPP_RETIRADA_TEMPLATE", "retirada");
  vi.stubEnv("WHATSAPP_ESTOQUE_TEMPLATE", "reposicao");
  vi.stubEnv("WHATSAPP_SACOLA_TEMPLATE", "sacola");
  expect(await enviarAvisos()).toBe(true);
  expect(mensagem).toHaveBeenCalledWith("5533", "sacola", ["abcdefff", "Rua 1"],
    expect.objectContaining({ referencia: "uj-estoque/sacola/3" }));
  expect(marcar).toHaveBeenCalledWith("3");
});

it("não tenta nenhum envio com a fila desligada, mesmo com modelo", async () => {
  vi.stubEnv("PONTOS_FILA_ATIVA", "0");
  vi.stubEnv("WHATSAPP_SACOLA_TEMPLATE", "sacola");
  expect(await enviarAvisos()).toBe(true);
  expect(mensagem).not.toHaveBeenCalled();
  expect(marcar).not.toHaveBeenCalled();
});
