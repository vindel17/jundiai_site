import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executar } from "./acoes";
import { operacoes } from "@/lib/pontos/regras";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/navigation", () => ({ redirect: (link: string) => { throw Error(link); } }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth } }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/reserva/equipe", () => ({ perfisDoUsuario: () => [] }));
vi.mock("@/lib/reserva/consultas", () => ({}));
vi.mock("@/lib/pontos/avisos", () => ({}));

const user = { id: crypto.randomUUID(), phone: "+5500900000001", phone_confirmed_at: "ok" };
const venda = crypto.randomUUID();
function formulario(canal = "loja") {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    venda, canal, aluno: "Aluno", escola: "EMEB", familia: "de outra conta",
    pago: "2027-01-15", total: "1", itens: JSON.stringify([{ itemId: "bermuda", tamanho: "8", qty: 1 }]),
  })) f.set(k, v);
  return f;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPERACAO_PEDIDOS", "1");
  vi.stubEnv("SEPARACAO_ANTECIPADA", "1");
  vi.useFakeTimers().setSystemTime(new Date("2027-01-15T03:00:00Z"));
  mocks.auth.mockResolvedValue({ data: { user } });
  mocks.rpc.mockResolvedValue({ error: null });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("Retirada sem hora marcada", () => {
  it.each([[undefined, undefined], ["1", "0"], ["0", "1"], ["1", undefined]])(
    "não retém peças após a abertura do voucher com operação %s e separação %s",
    async (operacao, separacao) => {
      vi.stubEnv("OPERACAO_PEDIDOS", operacao);
      vi.stubEnv("SEPARACAO_ANTECIPADA", separacao);
      expect(await executar("pedido", "", formulario())).toContain("separação antecipada está pausada");
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );
  it("não cria um pedido de outro canal durante a conferência do estoque", async () => {
    vi.stubEnv("OPERACAO_PEDIDOS", undefined);
    expect(await executar("pedido", "", formulario("casa"))).toContain("Nenhum pedido foi feito");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("confirma a lista pelo estoque da loja e usa a sessão e o preço do servidor", async () => {
    await expect(executar("pedido", "", formulario())).rejects.toThrow("/conta/pedidos#pedido-" + venda);
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(["expirar_estoque", "solicitar_separacao_loja"]);
    expect(mocks.rpc.mock.calls[1][1]).toMatchObject({
      uid_atual: user.id, fone: "5500900000001",
      dados: { total: 5240, canal: "loja", itens: [{ sku: "bermuda:8" }] },
    });
    expect(Object.keys(mocks.rpc.mock.calls[1][1].dados)).not.toContain("pago");
    expect(Object.keys(mocks.rpc.mock.calls[1][1].dados)).not.toContain("familia");
  });
  it("não retém por envio forjado antes de 15/01 ou com uma janela", async () => {
    const f = formulario();
    f.set("janela", crypto.randomUUID());
    expect(await executar("pedido", "", f)).toContain("retirada é livre");
    vi.setSystemTime(new Date("2027-01-15T02:59:59Z"));
    expect(await executar("pedido", "", formulario())).toContain("ainda não começaram");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("não repete o pedido no modo antigo se a capacidade acabar", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({
      error: { code: "P0001", message: "Separação pausada" },
    });
    expect(await executar("pedido", "", formulario())).toBe("Separação pausada");
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
  it("impede que a família altere a capacidade ou registre a cobrança", async () => {
    expect(await executar("limite_loja", "", formulario())).toContain("Acesso restrito");
    expect(await executar("pagar", "", formulario())).toContain("Acesso restrito");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(operacoes.limite_loja.parse({ quantidade: "0" })).toEqual({ quantidade: 0 });
    expect(operacoes.limite_loja.safeParse({ quantidade: "" }).success).toBe(false);
  });
});
