import { describe, expect, it } from "vitest";
import { kits, planejar, projetar, simularListas, sugerirLote, variacoes, vincularCodigos,
  type Posicao, type Gestao } from "./planejamento";

const base = { livre: 24, ritmo: 10, prazo: 3, seguranca: 0, fila: 0,
  entradas: [{ dias: 3, qtd: 20, tipo: "lote" as const }] };
const dados = (p: Partial<Posicao> = {}) => ({
  agora: "2027-01-05T16:00:00Z",
  config: { ativo: false, pdv: false, fila: false, ocupadas: 0, limite: 0 },
  listas: [], totalListas: 0, expediente: [], prazoReal: null, caixa: [], movimentos: [],
  avisos: { voltar: 0, falhas: 0, semEntrega: 0, pecas: 0 },
  grade: [{ sku: "calca:8", contado_em: "2027-01-04T16:00:00Z",
    saldo: 25, loja: 1, reservado: 6, reservado_loja: 1, bloqueado_fora: 2, bloqueado_loja: 3, transito: 2,
    minimo_loja: 2, alvo_loja: 10, ritmo: 2, prazo_dias: 5, seguranca: 2, aguardam: 1, site: 0, pdv: 0, anteriores: 0, pagas: 0,
    contato: 0, desde: null, devolvidas: 0, substitutas: 0, interessados: 0, da_loja: 0, ofertadas: 0,
    versao: 1, suspenso: false, ...p }],
  lotes: [], remessas: [{ id: "r1", sku: "calca:8", prevista: "2027-01-07", qtd: 2 }],
} satisfies Gestao);
const linha = (p?: Partial<Posicao>) => planejar(dados(p), []).find(l => l.sku === "calca:8")!;
describe("abastecimento e produção", () => {
  it("separa os dois riscos, sem contar a loja, bloqueios ou reservas duas vezes", () => {
    expect(linha()).toMatchObject({ sku: "calca:8", livre: 25, loja: 1, fora: 24, fisico: 38,
      repor: 7, proj: { produzir: 0 } });
    expect(linha({ saldo: 6, loja: 5 })).toMatchObject({ repor: 0, proj: { produzir: 5 } });
    expect(linha({ saldo: 3, loja: 1 })).toMatchObject({ repor: 2, proj: { produzir: 8 } });
  });
  it("não trata um saldo ausente ou em divergência como zero", () => {
    expect(linha({ suspenso: true })).toMatchObject({ livre: null, loja: null, proj: null, repor: null });
    expect(linha({ contado_em: null }).livre).toBeNull();
    expect(planejar(dados(), null)[0]).toMatchObject({ procura: null, livre: null });
    expect(linha({ saldo: 0, loja: 0, ritmo: 0 })).toMatchObject({ livre: 0, proj: { produzir: 1 } });
    expect(linha({ ritmo: null, site: 0, pdv: 0 }).proj).toBeNull();
  });
  it("sugere antecipar seis das vinte, dezesseis se atrasar um dia", () => {
    expect(projetar(base)).toMatchObject({ cobertura: 2.4, antecipar: 6, produzir: 0, faltaEm: 3, final: 14 });
    expect(projetar({ ...base, prazo: 4, entradas: [{ ...base.entradas[0], dias: 4 }] }).antecipar).toBe(16);
    expect(projetar({ ...base, ritmo: 8 }).pico).toBe(0);
  });
  it("não adianta uma entrada que já abasteceu o dia anterior", () => {
    expect(projetar({ ...base, livre: 0, entradas: [{ ...base.entradas[0], dias: 0 }] }))
      .toMatchObject({ produzir: 10, urgente: 10, antecipar: 0 });
    expect(projetar({ ...base, livre: 0, entradas: [{ ...base.entradas[0], dias: 1 }] }))
      .toMatchObject({ produzir: 10, urgente: 10, antecipar: 10 });
  });
  it("não promete lote atrasado e não trata transferência como produção", () => {
    expect(projetar({ ...base, entradas: [{ dias: -1, qtd: 20, tipo: "lote" }, { dias: 3, qtd: 4, tipo: "remessa" }] }))
      .toMatchObject({ antecipar: 0, urgente: 2, produzir: 2, atrasadas: 20, conferirTransito: 4 });
  });
  it("projeta apenas os pedidos, com as consultas preservadas como sinal independente", () => {
    const ls = planejar(dados({ ritmo: null, site: 5, pdv: 2 }), [
      { sku: "calca:8", pecas: 500, consultas: 10, faltaram: 50, zerado: 2, parcial: 0, desconhecido: 0 },
    ]);
    expect(ls.find(l => l.sku === "calca:8")).toMatchObject({ ritmo: 1, procura: 500, proj: { produzir: 0 } });
  });
});
describe("listas e códigos", () => {
  it("respeita as peças compartilhadas e as duas camisetas", () => {
    const s = Object.fromEntries(variacoes.map(v => [v.sku, 10]));
    expect(kits(s)[0].quantidade).toBe(5);
    expect(kits({ ...s, "bermuda:4": 1, "short-saia:4": 1 })[0].quantidade).toBe(2);
    expect(kits({})[0].quantidade).toBeNull();
  });
  it("simula em ordem sem reutilizar a mesma unidade em duas listas", () => {
    const ls = [{ a: 2, b: 1 }, { a: 2, b: 1 }];
    expect(simularListas({ a: 2, b: 1 }, ls, { a: 2 })).toMatchObject({ cabem: 1, soUma: { b: 1 } });
    expect(simularListas({ a: 2, b: null }, ls, { b: 3 }).incertas).toBe(2);
    const listas = [{ "calca:8": 2 }, { "calca:8": 2 }];
    expect(sugerirLote(planejar(dados({ saldo: 2 }), []), listas, 2))
      .toMatchObject({ usadas: 1, depois: { cabem: 1 }, antes: { cabem: 0 } });
  });
  it("preserva códigos literais, inclusive zeros à esquerda, e valida as duas colunas", () => {
    const r = vincularCodigos("calca:8\t001\r\ncalca:16\t0001\r\nblusa:M\t");
    expect(JSON.parse(r.configuracao!.JUNDIAI_MAPA_SKUS)).toEqual({ "001": "calca:8", "0001": "calca:16" });
    for (const s of ["calca:8\tx\ncalca:6\tX", "calca:8\ta\ncalca:8\tb", "calca:8\tcalca:6",
      "calca:18\ta", "calca:8\ta,b", "calca:8\t=2", "calca:8\t__proto__", "001"])
      expect(vincularCodigos(s).configuracao).toBeNull();
  });
});
