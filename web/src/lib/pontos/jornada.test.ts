import { describe, it, expect } from "vitest";
import { cnpjValido, destinoParceiro, ganhos, jornada } from "./jornada";
import { formatoArquivo } from "./arquivo";
import { lerSelecao } from "./carrinho";
describe("Jornada do comércio", () => {
  it("separa candidatura, acompanhamento e operação", () => {
    expect(destinoParceiro()).toBe("cadastro");
    expect(destinoParceiro("correcao")).toBe("cadastro");
    expect(destinoParceiro("cadastro")).toBe("acompanhamento");
    expect(destinoParceiro("inativo")).toBe("acompanhamento");
    expect(destinoParceiro("pausado")).toBe("painel");
  });
  it("valida CNPJ, limites e aceite", () => {
    expect(cnpjValido("11222333000181")).toBe(true);
    expect(cnpjValido("11222333000182")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
    const ponto = crypto.randomUUID();
    expect(
      jornada.limites.safeParse({
        ponto,
        horario: "9h às 17h",
        diario: 50,
        capacidade: 10,
      }).success,
    ).toBe(false);
    expect(jornada.enviar.safeParse({ ponto }).success).toBe(false);
    expect(
      jornada.atendente.parse({
        ponto,
        nome: "Ana",
        telefone: "(11) 99999-5555",
      }).telefone,
    ).toBe("5511999995555");
  });
  it("identifica assinaturas de arquivo", () => {
    const bytes = new TextEncoder();
    expect(formatoArquivo(bytes.encode("%PDF-1.7"))).toBe("application/pdf");
    expect(formatoArquivo(bytes.encode("<html>"))).toBeNull();
  });
  it("simula remuneração e interpreta carrinho sem duplicar itens", () => {
    expect(ganhos(2, 35000)).toBe(2550);
    expect(lerSelecao("blusa:8:2")?.blusa.qty).toBe(2);
    expect(lerSelecao("blusa:8:2,blusa:8:3")).toBeUndefined();
    expect(lerSelecao("blusa:8:1000")).toBeUndefined();
  });
});
