import { afterEach, expect, it, vi } from "vitest";
import { consultarSeparacaoLoja, rede } from "./dados";

const banco = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({
  adminConfigurado: () => true, createSupabaseAdminClient: banco,
}));
vi.mock("@/lib/supabase/server", () => ({}));

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("mantém as consultas das famílias sem saldos nem reservas durante a contagem", async () => {
  vi.stubEnv("OPERACAO_PEDIDOS", undefined);
  vi.stubEnv("SEPARACAO_ANTECIPADA", "1");
  expect(await rede("familia")).toMatchObject({
    pontos: [], saldos: {}, reservados: {}, direto: false, erro: false,
  });
  expect(await consultarSeparacaoLoja()).toBe(false);
  expect(banco).not.toHaveBeenCalled();
});

it("abrir a operação por si só não libera a separação na loja", async () => {
  vi.stubEnv("OPERACAO_PEDIDOS", "1");
  vi.stubEnv("SEPARACAO_ANTECIPADA", undefined);
  expect(await consultarSeparacaoLoja()).toBe(false);
  expect(banco).not.toHaveBeenCalled();
});
