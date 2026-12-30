import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consultarAgenda, consultarGuarda, remarcar, salvarKit } from "./familia-acoes";

const mocks = vi.hoisted(() => ({ usuario: vi.fn(), rpc: vi.fn(), refresh: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/pontos/dados", () => ({ usuarioOpcional: mocks.usuario }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mocks.rpc }) }));
const user = { id: crypto.randomUUID(), phone: "+5500900000001", phone_confirmed_at: "ok" };
const revisao = { id: crypto.randomUUID(), versao: 2, canal: "casa", ponto: null,
  tamanhos: { curta: "8", longa: "6", inferior: null, calca: "8", blusa: "6" } };

beforeEach(() => {
  vi.stubEnv("OPERACAO_PEDIDOS", "1");
  vi.clearAllMocks();
  mocks.usuario.mockResolvedValue(user);
  mocks.rpc.mockResolvedValue({ data: 3, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("Acesso da família à revisão e à agenda", () => {
  it("usa apenas a lista quando a operação está desativada", async () => {
    vi.stubEnv("OPERACAO_PEDIDOS", undefined);
    expect(await salvarKit(revisao)).toHaveProperty("erro");
    expect(await consultarGuarda()).toBe(false);
    expect(await consultarAgenda({ canal: "casa", ponto: null })).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("não salva endereço, dados de contato ou identificação enviados pelo navegador", async () => {
    expect(await salvarKit({ ...revisao, id_familia: "outro", telefone: "outro", cep: "00000000" })).toEqual({ versao: 3 });
    expect(mocks.rpc).toHaveBeenCalledWith("salvar_revisao_kit", {
      p_id: revisao.id, p_familia: user.id, p_fone: "5500900000001", p_versao: 2, p_canal: "casa",
      p_ponto: null, p_tamanhos: revisao.tamanhos,
    });
  });
  it("bloqueia a sessão sem confirmação e o destino incoerente", async () => {
    mocks.usuario.mockResolvedValueOnce({ ...user, phone_confirmed_at: null });
    expect(await salvarKit(revisao)).toHaveProperty("erro");
    expect(await consultarAgenda({ canal: "ponto", ponto: null })).toBeNull();
    expect(await salvarKit({ ...revisao, ponto: crypto.randomUUID() })).toHaveProperty("erro");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("libera prazos vencidos antes de oferecer nova disponibilidade", async () => {
    await consultarAgenda({ canal: "loja", ponto: null });
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(["expirar_estoque", "opcoes_operacao"]);
  });
  it("a remarcação consulta o agendamento anterior e a família da sessão", async () => {
    const pedido = { venda: crypto.randomUUID(), anterior: crypto.randomUUID(), janela: crypto.randomUUID() };
    expect(await remarcar({ ...pedido, familia: "outra" })).toBe("ok");
    expect(mocks.rpc).toHaveBeenCalledWith("remarcar_retirada", {
      p_familia: user.id, p_venda: pedido.venda, p_anterior: pedido.anterior, p_janela: pedido.janela,
    });
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});
