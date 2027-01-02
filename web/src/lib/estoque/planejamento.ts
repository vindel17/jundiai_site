import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { diaSP, type TotalProcura } from "./procura";

export const variacoes = CATALOGO.flatMap(i => TAMANHOS.map(t => ({
  sku: i.id + ":" + t, peca: i.id, nome: i.name, tamanho: t,
})));
export const nomeSku = (k: string) => {
  const v = variacoes.find(x => x.sku === k);
  return v ? v.nome + " " + v.tamanho : k;
};

export type Posicao = {
  sku: string; saldo: number | null; loja: number | null; reservado: number | null;
  reservado_loja: number | null; bloqueado_loja: number | null; bloqueado_fora: number | null;
  transito: number | null; contado_em: string | null; suspenso: boolean | null; versao: number | null;
  minimo_loja: number | null; alvo_loja: number | null; seguranca: number | null;
  prazo_dias: number | null; ritmo: number | null;
  site: number; pdv: number; anteriores: number; pagas: number; aguardam: number; ofertadas: number;
  contato: number; desde: string | null; devolvidas: number; substitutas: number;
  interessados: number; da_loja: number;
};
type Entrada = { id: string; sku: string; qtd: number; prevista: string };
export type Lista = Record<string, number>;
export type Gestao = {
  agora: string;
  config: { ativo: boolean; pdv: boolean; fila: boolean; ocupadas: number; limite: number };
  grade: Posicao[]; remessas: Entrada[];
  lotes: (Entrada & { etapa: string; inicio: string })[]; prazoReal: number | null;
  listas: Lista[]; totalListas: number;
  expediente: { dia: string; abertura: string; fechamento: string }[];
  avisos: { voltar: number; falhas: number; semEntrega: number; pecas: number };
  caixa: { id: string; criado: string; estado: "vendida" | "retida"; total: number; itens: { sku: string; qty: number }[] }[];
  movimentos: { id: number; ocorrido: string; sku: string; acao: string; referencia: string | null;
    motivo: string | null; livre: number; loja: number; reservado: number; delta_livre: number;
    delta_loja: number; delta_reservado: number; delta_transito: number; delta_bloqueado: number; suspenso: boolean }[];
};

type Projecao = {
  livre: number; ritmo: number; prazo: number; seguranca: number; fila: number;
  entradas: { dias: number; qtd: number; tipo: "remessa" | "lote" }[];
};
// Cada entrada vale após o consumo do dia previsto. Um atraso sem nova data
// exige conferência. Remessas são estoque existente, nunca produção nova.
export function projetar({ livre, ritmo, prazo, seguranca, fila, entradas }: Projecao) {
  const calendario = new Map<number, number>();
  const futuros = entradas.filter(e => e.dias >= 0 && e.dias <= prazo)
    .map(e => ({ ...e })).sort((a, b) => a.dias - b.dias);
  let lotes = 0, atrasadas = 0;
  for (const e of entradas) {
    if (e.dias < 0) { atrasadas += e.qtd; continue; }
    if (e.dias > prazo) continue;
    if (e.tipo === "lote") lotes += e.qtd;
    calendario.set(e.dias, (calendario.get(e.dias) ?? 0) + e.qtd);
  }
  let disponivel = livre - fila;
  let pico = 0, faltaEm: number | null = null, antecipar = 0, conferirTransito = 0, urgente = 0;
  let atendidoAntes = 0;
  for (let dia = 0; dia <= prazo; dia++) {
    const falta = Math.ceil(dia * ritmo - 1e-8) - disponivel;
    if (falta > 0 && faltaEm === null) faltaEm = dia;
    pico = Math.max(pico, falta);
    // O que foi adiantado deixa de ser entrada pendente na data original.
    const agora = Math.max(0, falta - atendidoAntes);
    let restante = agora;
    for (const e of futuros) {
      if (!restante) break;
      if (e.dias < dia || !e.qtd) continue;
      const q = Math.min(restante, e.qtd);
      if (e.tipo === "remessa") conferirTransito += q;
      else antecipar += q;
      e.qtd -= q;
      restante -= q;
    }
    urgente += restante;
    atendidoAntes += agora;
    const recebida = (calendario.get(dia) ?? 0) - futuros.filter(e => e.dias === dia).reduce((a, b) => a + b.qtd, 0);
    atendidoAntes -= recebida;
    disponivel += calendario.get(dia) ?? 0;
  }
  const final = disponivel - Math.ceil(ritmo * prazo - 1e-8);
  const produzir = Math.max(0, seguranca - final);
  // A urgência integra a necessidade total. Não somar pela segunda vez.

  return { cobertura: ritmo ? Math.max(0, livre - fila) / ritmo : null, faltaEm,
    pico, antecipar, conferirTransito, urgente, produzir, atrasadas, lotes, final };
}

export function planejar(g: Gestao, procura: TotalProcura[] | null, fator = 1, atraso = 0) {
  const hoje = diaSP(new Date(g.agora));
  const dias = (data: string) => Math.round((Date.parse(data) - Date.parse(hoje)) / 86400000);
  return variacoes.map(v => {
    const p = g.grade.find(s => s.sku === v.sku);
    const sinal = procura?.find(q => q.sku === v.sku);
    const livre = p?.contado_em && !p.suspenso ? p.saldo : null;
    const loja = livre !== null ? p?.loja ?? null : null;
    const fora = loja !== null && livre !== null ? livre - loja : null;
    const fisico = livre === null ? null : livre + (p?.reservado ?? 0) + (p?.bloqueado_loja ?? 0)
      + (p?.bloqueado_fora ?? 0) + (p?.transito ?? 0);
    const baixo = loja !== null && loja <= (p?.minimo_loja ?? 0);
    const repor = loja !== null && fora !== null && p?.alvo_loja != null && p.minimo_loja != null
      ? baixo ? Math.max(0, Math.min(fora, p.alvo_loja - loja - (p.transito ?? 0))) : 0 : null;
    const pedidos = (p?.site ?? 0) + (p?.pdv ?? 0);
    const ritmo = p?.ritmo != null ? p.ritmo * fator : pedidos > 0 ? pedidos / 7 * fator : null;
    const entradas = [
      ...g.lotes.filter(l => l.sku === v.sku).map(l => ({
        qtd: l.qtd, dias: dias(l.prevista) < 0 ? -1 : dias(l.prevista) + atraso, tipo: "lote" as const,
      })),
      ...g.remessas.filter(r => r.sku === v.sku).map(r => ({
        qtd: r.qtd, dias: dias(r.prevista), tipo: "remessa" as const,
      })),
    ];
    const proj = livre !== null && p?.prazo_dias != null && p.seguranca != null && ritmo !== null
      ? projetar({ livre, ritmo, prazo: p.prazo_dias, seguranca: p.seguranca, fila: p.aguardam, entradas }) : null;
    return { ...v, p, livre, fisico, fora, loja, baixo, repor, pedidos, ritmo, proj,
      procura: procura === null ? null : sinal?.pecas ?? 0, faltaram: procura === null ? null : sinal?.faltaram ?? 0,
      atrasadas: entradas.filter(e => e.dias < 0).reduce((a, b) => a + b.qtd, 0),
      filaSemPeca: livre === null ? null : Math.max(0, (p?.aguardam ?? 0) - livre) };
  });
}
export type Linha = ReturnType<typeof planejar>[number];

// As duas opções de parte inferior compartilham o restante do kit.
export function kits(saldos: Record<string, number | null>) {
  return TAMANHOS.map(t => {
    const n = (id: string) => saldos[id + ":" + t];
    const base = CATALOGO.map(i => n(i.id));
    if (base.some(v => v == null)) return { tamanho: t, quantidade: null, limitam: [] as string[] };
    const limites: [string, number][] = [
      ["Manga curta", Math.floor(n("camiseta-manga-curta")! / 2)],
      ["Manga longa", n("camiseta-manga-longa")!], ["Blusa", n("blusa")!],
      ["Calça", n("calca")!], ["Bermuda ou short-saia", n("bermuda")! + n("short-saia")!],
    ];
    const quantidade = Math.min(...limites.map(l => l[1]));
    return { tamanho: t, quantidade, limitam: limites.filter(l => l[1] === quantidade).map(l => l[0]) };
  });
}

export function simularListas(livres: Record<string, number | null>, listas: Lista[], lote: Lista = {}) {
  const saldo = { ...livres };
  for (const [sku, qtd] of Object.entries(lote)) {
    if (saldo[sku] != null) saldo[sku] += qtd;
  }
  let cabem = 0, incertas = 0, varias = 0;
  const soUma: Record<string, number> = {};
  for (const lista of listas) {
    const itens = Object.entries(lista);
    if (!itens.length || itens.some(([k]) => saldo[k] == null)) { incertas++; continue; }
    const faltas = itens.filter(([k, q]) => saldo[k]! < q);
    if (faltas.length === 1) {
      const k = faltas[0][0]; soUma[k] = (soUma[k] ?? 0) + 1;
    } else if (faltas.length) varias++;
    else {
      cabem++;
      for (const [k, q] of itens) saldo[k]! -= q;
    }
  }
  return { cabem, incertas, varias, soUma, restantes: listas.length - cabem };
}

// Reserva capacidade para compromissos antes de testar a grade de pré-reservas.
// A sugestão usa a ordem das listas e simula novamente o resultado integral.
export function sugerirLote(linhas: Linha[], listas: Lista[], limite: number, porPeca: Lista = {}) {
  const livres = Object.fromEntries(linhas.map(l => [l.sku,
    l.livre === null || (l.filaSemPeca ?? 0) > 0 ? null : l.livre - (l.p?.aguardam ?? 0)]));
  const lote: Lista = {};
  let livre = Math.max(0, Math.floor(limite));
  const saldo = { ...livres };
  for (const lista of listas) {
    const faltas = Object.entries(lista).map(([sku, q]) => ({
      sku, qtd: saldo[sku] == null ? Infinity : Math.max(0, q - saldo[sku]),
    }));
    if (faltas.some(i => (lote[i.sku] ?? 0) + i.qtd > (porPeca[i.sku] ?? Infinity))) continue;
    const n = faltas.reduce((a, v) => a + v.qtd, 0);
    if (n > livre) continue;
    livre -= n;
    for (const { sku, qtd } of faltas) {
      if (qtd) lote[sku] = (lote[sku] ?? 0) + qtd;
      saldo[sku] = saldo[sku]! + qtd - lista[sku];
    }
  }
  const antes = simularListas(livres, listas);
  const depois = simularListas(livres, listas, lote);
  // Não recomendar uma composição que piora o resultado ao reaplicar a fila.
  return depois.cabem > antes.cabem ? { antes, depois, lote, usadas: limite - livre }
    : { antes, depois: antes, lote: {} as Lista, usadas: 0 };
}

export function vincularCodigos(texto: string) {
  const mapa: Record<string, string> = Object.create(null);
  const vistos = new Set<string>();
  const unicos = new Set<string>();
  const erros: string[] = [];
  const linhas = texto.replace(/\r\n?/g, "\n").split("\n");
  for (const [i, linha] of linhas.entries()) {
    if (!linha.trim()) continue;
    const [sku, codigo, ...resto] = linha.split("\t");
    if (codigo === "" && !resto.length && variacoes.some(v => v.sku === sku)) continue;
    if (resto.length || !variacoes.some(v => v.sku === sku) || !codigo ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,79}$/.test(codigo) ||
      (variacoes.some(v => v.sku === codigo) && codigo !== sku)) {
      erros.push("Confira as duas colunas na linha " + (i + 1) + ".");
      continue;
    }
    if (vistos.has(sku) || unicos.has(codigo.toUpperCase())) {
      erros.push("Peça ou código repetido na linha " + (i + 1) + ".");
      continue;
    }
    vistos.add(sku);
    unicos.add(codigo.toUpperCase());
    mapa[codigo] = sku;
  }
  const chaves = Object.keys(mapa);
  return { erros, quantidade: chaves.length, configuracao: erros.length || !chaves.length ? null : {
    JUNDIAI_MAPA_SKUS: JSON.stringify(mapa), JUNDIAI_VOUCHER_SKUS: chaves.join(","),
  } };
}
