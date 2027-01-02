import { describe, expect, it } from "vitest";
import { autenticarBalcao, comandoBalcao, dadosBalcao, painelBalcao } from "./balcao";

const id = "dac6108d-9386-4e80-8e37-9c2d567a8255";
const item = { itemId: "bermuda", tamanho: "8", qty: 2 };
const cmd = { acao: "reter", id, operador: "12", itens: [item] };

describe("caixa da loja parceira", () => {
  it("falha fechado quando o token está ausente ou não confere", () => {
    const segredo = "a".repeat(40);
    expect(autenticarBalcao("Bearer ", "")).toBe(false);
    expect(autenticarBalcao(null, segredo)).toBe(false);
    expect(autenticarBalcao("Bearer " + "b".repeat(40), segredo)).toBe(false);
    expect(autenticarBalcao("Bearer " + segredo, segredo)).toBe(true);
  });
  it("recusa escopo, preço, operador ou quantidade indevidos", () => {
    for (const invalido of [{ canal: "site" }, { deposito: 7 }, { gestor: true }, { operador: "" },
      { itens: [item, item] }, { itens: [{ ...item, preco: 10 }] }, { itens: [{ ...item, qty: -2 }] }]) {
      expect(comandoBalcao.safeParse({ ...cmd, ...invalido }).success).toBe(false);
    }
    const valido = comandoBalcao.parse(cmd);
    if (valido.acao !== "reter") throw Error("operação");
    expect(dadosBalcao(valido)).toEqual({ itens: [{ sku: "bermuda:8", qty: 2, preco: 5240 }] });
  });
  it("descarta campos extras do banco inclusive dentro dos itens", () => {
    const painel = painelBalcao.parse({ ativo: true, central: 999, pedidos: [id],
      grade: [{ sku: "bermuda:8", livre: 2, baixo: false, fora: 999 }], remessas: [],
      vendas: [{ id, estado: "vendida", criado: "2027-01-01T16:00:00Z", confirmado: null, total: 10480,
        telefone: "sigiloso", itens: [{ sku: "bermuda:8", qty: 2, preco: 5240, saldo: 999 }] }],
    });
    expect(painel.grade[0].livre).toBe(2);
    expect(JSON.stringify(painel)).not.toMatch(/999|telefone|central|fora|pedidos|saldo/);
  });
});
