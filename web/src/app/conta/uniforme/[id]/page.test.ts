import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Uniforme from "./page";

const banco = vi.hoisted(() => ({
  eq: vi.fn().mockReturnThis(),
  neq: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  rede: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => { throw new Error(destino); },
  notFound: () => { throw new Error("ausente"); },
}));
vi.mock("./revisao", () => ({ Revisao: () => null }));
vi.mock("@/lib/pontos/dados", () => ({
  usuario: async () => ({ phone_confirmed_at: "teste", phone: "teste", id: "familia" }),
  rede: banco.rede,
}));
vi.mock("@/lib/reserva/consultas", () => ({
  listarReservasDoTelefone: async () => ({ linhas: [{ id: "r1", aluno: "Exemplo" }] }),
  reservasAtivas: (linhas: unknown) => linhas,
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => banco }));

const abrir = (id = "r1") => Uniforme({ params: Promise.resolve({ id }) });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPERACAO_PEDIDOS", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-18T10:00:00-03:00"));
  banco.rede.mockResolvedValue({ erro: false, direto: true, pontos: [], saldos: { "blusa:8": 4 } });
  banco.maybeSingle.mockResolvedValue({ data: null, error: null });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("Retomada do pedido por reserva", () => {
  it("reabre o pedido existente somente da família e da reserva atuais", async () => {
    banco.maybeSingle.mockResolvedValue({ data: { id: "exemplo" }, error: null });
    await expect(abrir()).rejects.toThrow("/conta/pedidos#pedido-exemplo");
    expect(banco.eq.mock.calls).toEqual([["familia", "familia"], ["reserva_id", "r1"]]);
    expect(banco.neq).toHaveBeenCalledWith("estado", "cancelado");
  });

  it("confere a reserva da conta antes de buscar pedido", async () => {
    await expect(abrir("outra")).rejects.toThrow("ausente");
    expect(banco.rede).not.toHaveBeenCalled();
    expect(banco.from).not.toHaveBeenCalled();
  });

  it("antes da liberação mantém a prévia sem procurar venda", async () => {
    vi.setSystemTime(new Date("2027-01-14T19:00:00-03:00"));
    expect((await abrir()).props).toMatchObject({ liberado: false, saldos: {} });
    expect(banco.from.mock.calls).toEqual([["revisao_kit"]]);
    expect(banco.eq.mock.calls).toEqual([["reserva", "r1"], ["familia", "familia"]]);
  });

  it("permite continuar sem pedido e bloqueia se faltar a conferência", async () => {
    expect((await abrir()).props).toMatchObject({ falhaEstoque: false, saldos: { "blusa:8": 4 } });
    banco.maybeSingle.mockResolvedValue({ error: { message: "falha" } });
    expect((await abrir()).props).toMatchObject({ falhaEstoque: true, saldos: {} });
  });

  it("mantém o kit e a consulta de pedidos na 0023 sem revisão remota ou estoque exposto", async () => {
    vi.stubEnv("OPERACAO_PEDIDOS", "0");
    banco.rede.mockResolvedValue({ erro: false, direto: true, pontos: [{ id: "p1" }], saldos: { "blusa:8": 7 } });
    const { props } = await abrir();
    expect(props).toMatchObject({ operacao: false, direto: false, pontos: [], saldos: {}, rascunho: null,
      falhaRevisao: false, reserva: { id: "r1", aluno: "Exemplo" } });
    expect(banco.rede).toHaveBeenCalledWith("familia");
    expect(banco.from.mock.calls).toEqual([["venda_ponto"]]);
    expect(banco.select.mock.calls).toEqual([["id"]]);
  });

  it("abre a revisão antes do voucher sem buscar tabelas novas na 0023", async () => {
    vi.stubEnv("OPERACAO_PEDIDOS", undefined);
    vi.setSystemTime(new Date("2026-12-30T10:00:00-03:00"));
    expect((await abrir()).props).toMatchObject({ operacao: false, liberado: false, saldos: {} });
    expect(banco.from).not.toHaveBeenCalled();
  });
});
