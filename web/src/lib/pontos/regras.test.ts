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
describe("Pedidos no ponto", () => {
  it("calcula preços pelo catálogo sem aceitar atribuição do cliente", () => {
    const r = operacoes.pedido.parse({
      ...pedido,
      itens: JSON.stringify([item]),
    });
    expect(r.total).toBe(22000);
    expect(r).not.toHaveProperty("indicada");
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
