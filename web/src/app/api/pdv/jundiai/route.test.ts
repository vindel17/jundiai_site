import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modoBalcao } from "@/lib/estoque/balcao";
import { POST } from "./route";

const { rpc, registrar } = vi.hoisted(() => ({ rpc: vi.fn(), registrar: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/estoque/registro", () => ({ registrarProcura: registrar }));

const chave = "c".repeat(64);
const outra = "x".repeat(64);
const visita = { id: "dac6108d-9386-4e80-8e37-9c2d567a8255", operador: "12" };
const itens = [{ itemId: "blusa", tamanho: "P", qty: 3 }, { itemId: "calca", tamanho: "4", qty: 1 }];
const grade = [{ sku: "blusa:P", livre: 0, baixo: true }, { sku: "calca:4", livre: null, baixo: false }];
const painel = { acao: "painel", pagina: 1 };
const pedir = (dados: object, token = chave, extra: Record<string, string> = {}) =>
  POST(new Request("https://example.test/api/pdv/jundiai", {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json", ...extra },
    body: JSON.stringify(dados),
  }));

beforeEach(() => {
  vi.stubEnv("JUNDIAI_PDV_CONSULTA_TOKEN", chave);
  vi.stubEnv("JUNDIAI_PDV_TOKEN", outra);
  registrar.mockResolvedValue(true);
  rpc.mockResolvedValue({ data: {
    ativo: true, grade: grade.map(i => ({ ...i, geral: 900 })), site: ["privado"],
    remessas: [{ id: visita.id, sku: "blusa:P", qtd: 5, prevista: "2027-01-20" }],
    vendas: [{ id: visita.id, estado: "vendida", criado: "2027-01-01T16:00:00Z", confirmado: null,
      total: 9715, itens: [{ sku: "blusa:P", qty: 1, preco: 9715 }] }],
  } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("conector limitado à loja", () => {
  it("omite histórico, remessas e saldo externo mesmo com caixa aberto no banco", async () => {
    expect(modoBalcao()).toBe("consulta");
    const resposta = await pedir(painel);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("cache-control")).toContain("no-store");
    expect(await resposta.json()).toEqual({ somenteConsulta: true, ativo: false, grade, vendas: [], remessas: [], mais: false });
    expect(registrar).not.toHaveBeenCalled();
  });
  it("registra somente a procura no canal físico, diferenciando zero de saldo pendente", async () => {
    const pedido = { ...visita, acao: "procura", itens };
    expect((await pedir(pedido)).status).toBe(200);
    expect(registrar).toHaveBeenCalledWith("pdv", "balcao/" + visita.id, itens, { "blusa:P": 0 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("painel_balcao", { p_pagina: 1 });
    registrar.mockResolvedValueOnce(false);
    expect((await pedir(pedido)).status).toBe(503);
  });
  it("nega qualquer movimento antes de ler saldo ou anotar procura", async () => {
    for (const cmd of [
      { acao: "reter", itens }, { acao: "receber", ref: visita.id, qtd: 5 },
      { acao: "confirmar", ref: visita.id, comprovante: "teste01", conferido: "sim" },
      { acao: "cancelar", ref: visita.id, semDebito: "sim" },
    ]) expect((await pedir({ ...visita, ...cmd })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });
  it("não aceita origem de navegador, chave anterior ou desvio de canal", async () => {
    expect((await pedir(painel, chave, { origin: "https://example.test" })).status).toBe(401);
    expect((await pedir(painel, outra)).status).toBe(401);
    expect((await pedir({ ...visita, acao: "procura", canal: "site", itens })).status).toBe(400);
    vi.stubEnv("JUNDIAI_PDV_CONSULTA_TOKEN", "curta");
    expect(modoBalcao()).toBe("desligado");
    expect((await pedir(painel, outra)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });
  it("preserva o modo completo separado quando não há chave de consulta", async () => {
    vi.stubEnv("JUNDIAI_PDV_CONSULTA_TOKEN", undefined);
    expect(modoBalcao()).toBe("completo");
    expect((await pedir(painel, chave)).status).toBe(401);
    expect(await (await pedir(painel, outra)).json()).toMatchObject({ ativo: true, vendas: [{ id: visita.id }] });
  });
});
