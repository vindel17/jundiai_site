import { describe, expect, it, vi } from "vitest";
import { convitePonto, veioDoPonto } from "./indicacao";
import { operacoes } from "./regras";

const item = { itemId: "blusa", qty: 2, tamanho: "8", preco: 1 };
const pedido = {
  aluno: "Ana",
  escola: "EMEB",
  ponto: crypto.randomUUID(),
  venda: crypto.randomUUID(),
  total: 1,
  indicada: true,
};
describe("Pedidos com reserva de estoque", () => {
  it("calcula preços pelo catálogo sem aceitar atribuição do cliente", () => {
    const r = operacoes.pedido.parse({
      ...pedido,
      itens: JSON.stringify([item]),
    });
    expect(r.total).toBe(19430);
    expect(r.canal).toBe("ponto");
    expect(r).not.toHaveProperty("indicada");
  });
  it.each(["loja", "casa"])("reserva para %s sem aceitar ponto, prazo ou frete do cliente", (canal) => {
    const dados = { ...pedido, canal, itens: JSON.stringify([item]) };
    expect(operacoes.pedido.safeParse(dados).success).toBe(false);
    const r = operacoes.pedido.parse({
      ...dados, ponto: undefined, expira_em: "2099-09-01", frete: 10,
    });
    expect(r).toMatchObject({ canal, total: 19430 });
    expect(r).not.toHaveProperty("expira_em");
    expect(r).not.toHaveProperty("frete");
    expect(r).not.toHaveProperty("indicada");
  });
  it("exige um ponto válido na retirada pelo parceiro", () => {
    expect(operacoes.pedido.safeParse({
      ...pedido, ponto: undefined, itens: JSON.stringify([item]),
    }).success).toBe(false);
  });
  it("rejeita variações inválidas, repetidas e quantidades negativas", () => {
    for (const itens of [
      [item, item],
      [{ ...item, qty: -1 }],
      [{ ...item, tamanho: "XX" }],
      [{ ...item, itemId: "teste" }],
      [],
    ]) {
      expect(
        operacoes.pedido.safeParse({ ...pedido, itens: JSON.stringify(itens) })
          .success,
      ).toBe(false);
    }
  });
  it("vincula a comissão ao ponto do convite dentro do prazo", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "teste");
    try {
      const token = convitePonto(pedido.ponto);
      expect(veioDoPonto(pedido.ponto, token)).toBe(true);
      expect(veioDoPonto("outro", token)).toBe(false);
      expect(
        veioDoPonto(pedido.ponto, convitePonto(pedido.ponto, Date.now() - 1)),
      ).toBe(false);
      expect(veioDoPonto(pedido.ponto, pedido.ponto)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
