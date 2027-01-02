import { afterEach, describe, expect, it, vi } from "vitest";
import { destaques, priorizar } from "./analise";
import { validarMovimento } from "./comandos";

const sinais = destaques([], ["calca:4", "calca:6", "blusa:P"].map((sku, i) =>
  ({ sku, consultas: 1, pecas: i + 1, faltaram: 1, zerado: 1, parcial: 0, desconhecido: 0,
    telefone: "contato-privado", aluno: "nome-privado" })), "procura");
const simular = (text: string) => {
  const envio = vi.fn(async () => Response.json({ content: [{ text }] }));
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  vi.stubGlobal("fetch", envio);
  return envio;
};
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("gestão de estoque", () => {
  it("usa só índices de sugestões existentes e mantém os campos privados fora da IA", async () => {
    const envio = simular("[2,0,1]");
    const resultado = await priorizar(sinais, "procura");
    expect(resultado).toMatchObject({ ia: true, itens: [sinais[2], sinais[0], sinais[1]] });
    expect(JSON.stringify(envio.mock.calls)).not.toContain("privado");
  });
  it.each(["[0,0]", "[55]", "produção livre", "[]", "[1.5]", '["0"]'])("descarta respostas inválidas %s", async texto => {
    simular(texto);
    expect(await priorizar(sinais, "procura")).toEqual({ ia: false, itens: sinais });
  });
  it("rejeita contagem vazia, negativos, estoque enviado pelo cliente e ator forjado", () => {
    const id = "dac6108d-9386-4e80-8e37-9c2d567a8255";
    const f = new FormData();
    for (const [k, v] of Object.entries({ acao: "contar", sku: "calca:4", loja: "0", fora: "0", versao: "0", motivo: "primeira contagem" }))
      f.set(k, v);
    expect(validarMovimento(id, f)).toMatchObject({ loja: 0, fora: 0 });
    for (const [k, v] of [["loja", ""], ["loja", "-1"], ["fora", "1.5"], ["autor", "outra pessoa"], ["saldo", "1000"]]) {
      const t = new FormData(); f.forEach((a,b) => t.set(b,a)); t.set(k,v);
      expect(validarMovimento(id, t)).toBeNull();
    }
  });
});
