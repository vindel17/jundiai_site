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
it("seleciona os dois modelos e mantém falhas na fila", async () => {
  vi.stubEnv("WHATSAPP_RETIRADA_TEMPLATE", "retirada");
  vi.stubEnv("WHATSAPP_ESTOQUE_TEMPLATE", "reposicao");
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
});
