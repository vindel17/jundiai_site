import { nomeSku, type Linha } from "./planejamento";
import type { TotalProcura } from "./procura";

export const focos = ["prioridades", "loja", "producao", "procura"] as const;
export type Foco = typeof focos[number];
type Sinal = { sku: string; foco: Foco; ordem: number; evidencia: string };
export function destaques(linhas: Linha[], procura: TotalProcura[] | null, foco: Foco) {
  const sinais: Sinal[] = [];
  for (const l of linhas) {
    const registrar = (area: Foco, ordem: number, evidencia: string) =>
      sinais.push({ sku: l.sku, foco: area, ordem, evidencia });
    if (l.p?.suspenso) registrar("prioridades", 0, "Recontar a variação suspensa e conferir as reservas.");
    if (l.p?.contato) registrar("prioridades", 1, "Conferir " + l.p.contato + " contatos pendentes na fila.");
    if (l.atrasadas) registrar("producao", 2, "Verificar o atraso de " + l.atrasadas + " un. antes de programar outra entrada.");
    if (l.filaSemPeca) registrar("producao", 3, "A fila ainda precisa de " + l.filaSemPeca + " un. além do saldo livre.");
    if (l.baixo) registrar("loja", l.loja === 0 ? 4 : 6,
      l.repor ? "Enviar " + l.repor + " un. para a parceira. Livres na loja " + l.loja + ", fora " + l.fora + " e a caminho " + l.p?.transito + "."
      : l.repor === null ? "Definir mínimo e alvo para a loja. Há " + l.loja + " un. livres no balcão."
      : "Loja com " + l.loja + " un. Verificar as " + l.p?.transito + " em trânsito e o saldo fora da loja.");
    const p = l.proj;
    if (p?.antecipar) registrar("producao", 4, "Negociar a antecipação de " + p.antecipar + " un. do lote. Risco de falta em " + p.faltaEm + " dia(s).");
    if (p?.produzir) registrar("producao", p.urgente ? 4 : 7, "Avaliar " + p.produzir + " un. adicionais para " +
      l.p?.prazo_dias + " dia(s), com " + l.ritmo?.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " un. por dia.");
    if (p?.conferirTransito) registrar("loja", 5, "Conferir a chegada de " + p.conferirTransito + " un. em trânsito antes de prometer peças.");
  }
  for (const p of procura ?? []) {
    const l = linhas.find(x => x.sku === p.sku);
    if (p.faltaram || p.desconhecido || p.pecas) sinais.push({
      sku: p.sku, foco: "procura", ordem: p.faltaram && l?.pedidos === 0 ? 4 : p.faltaram ? 6 : 9,
      evidencia: "Em 7 dias, " + p.pecas + " peças procuradas, " + p.faltaram + " em falta e " +
        p.desconhecido + " consultas sem contagem." + (l?.pedidos === 0 ? " Sem pedidos ativos no período." : ""),
    });
  }
  return sinais.filter(s => foco === "prioridades" || s.foco === foco)
    .sort((a, b) => a.ordem - b.ordem || (procura?.find(p => p.sku === b.sku)?.pecas ?? 0)
      - (procura?.find(p => p.sku === a.sku)?.pecas ?? 0));
}

// A IA só ordena sugestões existentes. O texto, as quantidades e os prazos
// vêm dos cálculos acima. Nenhuma ação nem chave do sistema é aceita na saída.
export async function priorizar(sinais: Sinal[], foco: Foco) {
  const opcoes = sinais.slice(0, 45);
  const chave = process.env.ANTHROPIC_API_KEY?.trim();
  const padrao = opcoes.slice(0, 5);
  if (opcoes.length < 2 || !chave) return { ia: false, itens: padrao };
  try {
    const resposta = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(9000), cache: "no-store",
      headers: { "x-api-key": chave, "anthropic-version": "2026-10-21", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-5-5", max_tokens: 300, output_config: { effort: "low" },
        system: "Priorize ações de estoque de uniformes. Primeiro divergências e compromissos, depois risco de ruptura e transferência antes de produzir. Diversifique os tamanhos. Consulta não é venda. Retorne somente uma lista JSON de até cinco índices inteiros distintos, começando do zero. Não inclua texto.",
        messages: [{ role: "user", content: JSON.stringify({ foco, opcoes: opcoes.map((s, indice) => ({
          indice, peca: nomeSku(s.sku), area: s.foco, sinal: s.evidencia,
        })) }) }],
      }),
    });
    if (!resposta.ok) throw Error();
    const resultado: unknown = JSON.parse((await resposta.json()).content[0].text);
    if (!Array.isArray(resultado) || !resultado.length || resultado.length > 5 ||
      !resultado.every(n => Number.isInteger(n) && n >= 0 && n < opcoes.length) ||
      new Set(resultado).size !== resultado.length) throw Error();
    const prioritarios = opcoes.filter(s => s.ordem <= 1);
    return { ia: true, itens: [...new Set([...prioritarios, ...resultado.map(n => opcoes[n]), ...padrao])].slice(0, 5) };
  } catch {
    return { ia: false, itens: padrao };
  }
}
