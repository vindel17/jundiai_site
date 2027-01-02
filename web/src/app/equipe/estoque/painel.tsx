"use client";

import type { ModoBalcao } from "@/lib/estoque/balcao";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { diaSP, type TotalProcura } from "@/lib/estoque/procura";
import { kits, nomeSku, planejar, sugerirLote, type Gestao, type Linha } from "@/lib/estoque/planejamento";
import { Configuracao, Contagem, instante, Logistica } from "./formularios";
import { Analise, Codigos } from "./analise";
import s from "./estoque.module.css";

const abas = {
  geral: "Visão geral", loja: "Abastecer loja", producao: "Produzir", ajuste: "Contar e movimentar",
  logistica: "Remessas e lotes", listas: "Kits e listas", historico: "Histórico",
  calendario: "Expediente e acessos", codigos: "Códigos do PDV",
};
type Aba = keyof typeof abas;
function Tabela({ titulo, colunas, children }: { titulo: string; colunas: string[]; children: ReactNode }) {
  return <div tabIndex={0} role="region" aria-label={titulo} className={s.rolagem}>
    <table><thead><tr>{colunas.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
      <tbody>{children}</tbody></table>
  </div>;
}
const n = (v: number | null | undefined, digitos = 0) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: digitos });
const delta = (q: number) => (q > 0 ? "+" : "") + n(q);
const ordem = (l: Linha) => l.p?.suspenso ? 0 : l.atrasadas ? 1 : l.filaSemPeca ? 2 :
  l.proj?.faltaEm != null ? 3 : l.proj?.produzir ? 4 : l.livre === 0 ? 5 : l.livre == null ? 7 : 6;

function Listas({ g, linhas }: { g: Gestao; linhas: Linha[] }) {
  const [limite, mudar] = useState(100);
  const k = kits(Object.fromEntries(linhas.map(l => [l.sku, l.livre])));
  const r = useMemo(() => sugerirLote(linhas, g.listas, limite), [linhas, g, limite]);
  return <>
    <section className={s.bloco}>
      <h2>Simular um lote para pré-reservas</h2>
      <p>Teste a capacidade disponível depois de atender a fila de reposição. As listas sem pedido são consideradas
        na ordem de entrada. A simulação só desconta listas completas e não altera os saldos.</p>
      <label>Capacidade em peças<input value={limite} type="number" min={0} max={1000000}
        onChange={e => mudar(Math.min(1000000, Math.max(0, Math.trunc(Number(e.target.value)))))} /></label>
      <p>Das {g.totalListas} listas, simulamos {g.listas.length}. Hoje cabem <b>{r.antes.cabem}</b>.
        Com mais <b>{r.usadas}</b> peças cabem <b>{r.depois.cabem}</b>.
        Ficariam pendentes {r.depois.restantes}, incluindo {r.depois.incertas} com contagem ou fila a resolver.</p>
      {r.usadas > 0 && <ul>{Object.entries(r.lote).map(([sku, q]) => <li key={sku}>{nomeSku(sku)} — {q} un.</li>)}</ul>}
      <p>Este cenário usa a prioridade de chegada. Confira material e tempo de costura antes de aprovar qualquer lote.</p>
    </section>
    <h2>Kits completos por tamanho</h2>
    <p>O kit usa duas camisetas curtas e uma longa, blusa, calça e uma das duas partes de baixo.
      O traço indica que falta conferir pelo menos uma peça.</p>
    <Tabela titulo="Kits" colunas={["Tamanho", "Kits possíveis", "O que limita a montagem"]}>
      {k.map(x => <tr key={x.tamanho}><th scope="row">{x.tamanho}</th><td>{n(x.quantidade)}</td>
        <td>{x.limitam.join(", ") || "Conferir grade"}</td></tr>)}
    </Tabela>
  </>;
}

function Historico({ g }: { g: Gestao }) {
  return <>
    <h2>Movimentos recentes</h2>
    <p>Últimos 80 registros. Os sinais mostram o que entrou ou saiu de cada saldo.
      A coluna da loja já faz parte da quantidade geral.</p>
    <Tabela titulo="Movimentos" colunas={["Quando", "Peça", "Ação", "Geral", "Loja", "Reserva", "Bloqueio", "Trânsito", "Livre após", "Motivo", "Ref."]}>
      {g.movimentos.map(m => <tr key={m.id}><th scope="row">{instante(m.ocorrido)}</th><td>{nomeSku(m.sku)}</td>
        <td>{m.acao.replaceAll("_", " ")}</td><td>{delta(m.delta_livre)}</td><td>{delta(m.delta_loja)}</td>
        <td>{delta(m.delta_reservado)}</td><td>{delta(m.delta_bloqueado)}</td><td>{delta(m.delta_transito)}</td>
        <td>{m.suspenso ? "Suspenso" : m.livre}</td><td>{m.motivo ?? "—"}</td><td>{m.referencia?.slice(0, 8) ?? "—"}</td></tr>)}
    </Tabela>
    {!g.movimentos.length && <p>Ainda não há movimentos.</p>}
  </>;
}

export function PainelEstoque({ g, procura, avisos, modo }: {
  g: Gestao | null; procura: TotalProcura[] | null; avisos: boolean; modo: ModoBalcao;
}) {
  const router = useRouter();
  const [aba, abrir] = useState<Aba>("geral");
  const [peca, selecionar] = useState("");
  const [tamanho, escolher] = useState("");
  const [apenas, filtrar] = useState(false);
  const [alvo, definir] = useState("camiseta-manga-curta:4");
  const [fator, variar] = useState(1);
  const [atraso, atrasar] = useState(0);
  const linhas = useMemo(() => g ? planejar(g, procura, aba === "producao" ? fator : 1,
    aba === "producao" ? atraso : 0) : [], [g, procura, aba, fator, atraso]);
  if (!g) return <>
    <section className={s.bloco}><h2>Procura dos últimos 7 dias</h2>
      <p>{procura === null ? "Leitura da procura indisponível." : procura.length ?
        procura.reduce((a, p) => a + p.pecas, 0) + " peças procuradas em " + procura.length + " combinações de peça e tamanho." :
        "Ainda não há consultas registradas neste período."}</p>
      <Link href="/equipe/procura">Ver por tamanho e canal</Link>
    </section>
    <Analise /><Codigos />
  </>;
  const validadas = linhas.filter(l => l.livre !== null);
  const conferir = linhas.length - validadas.length;
  const registro = linhas.find(l => l.sku === alvo)!;
  const pendencia = (l: Linha) => aba === "loja" ? l.baixo || !!l.atrasadas || !!l.p?.da_loja :
    aba === "producao" ? ordem(l) <= 5 || !!l.faltaram : ordem(l) !== 6 || l.baixo || !!l.p?.contato;
  const visiveis = linhas.filter(l => (!peca || l.peca === peca) && (!tamanho || l.tamanho === tamanho) && (!apenas || pendencia(l)));
  if (aba === "producao") visiveis.sort((a, b) => ordem(a) - ordem(b) ||
    (a.proj?.faltaEm ?? Infinity) - (b.proj?.faltaEm ?? Infinity) || (b.proj?.produzir ?? 0) - (a.proj?.produzir ?? 0));
  if (aba === "loja") visiveis.sort((a, b) => Number(b.baixo) - Number(a.baixo) || (b.repor ?? 0) - (a.repor ?? 0));
  const rotulo = (l: Linha) => <th scope="row"><button className={s.nome} onClick={() => {
    definir(l.sku); abrir("ajuste");
  }}>{nomeSku(l.sku)}</button></th>;
  return <>
    <div className={s.topo}>
      <span>Posição de {instante(g.agora)} em Brasília</span>
      <button onClick={() => router.refresh()}>Atualizar saldos</button>
    </div>
    <div className={s.totais}>
      <button onClick={() => abrir("geral")}>Livres no geral<b>{validadas.length ? n(validadas.reduce((a,l) => a + l.livre!,0)) : "—"}</b>
        <small>{validadas.length} de {linhas.length} posições conferidas</small></button>
      <button onClick={() => abrir("loja")}>Livres na loja<b>{validadas.length ? n(validadas.reduce((a,l) => a + l.loja!,0)) : "—"}</b>
        <small>Já incluídas no geral</small></button>
      <button onClick={() => abrir("loja")}>Enviar à loja<b>{linhas.some(l => l.repor !== null) ? n(linhas.reduce((a,l) => a + (l.repor ?? 0),0)) : "—"}</b>
        <small>{linhas.filter(l => l.baixo).length} no mínimo ou abaixo</small></button>
      <button onClick={() => abrir("producao")}>Produção adicional<b>{linhas.some(l => l.proj) ? n(linhas.reduce((a,l) => a + (l.proj?.produzir ?? 0),0)) : "—"}</b>
        <small>{linhas.filter(l => l.proj).length} posições com projeção</small></button>
    </div>
    <nav className={s.abas} aria-label="Gestão de estoque">
      {(Object.keys(abas) as Aba[]).map(a => <button key={a} onClick={() => abrir(a)}
        aria-current={a === aba ? "page" : undefined}>{abas[a]}</button>)}
    </nav>
    {aba === "geral" && <>
      <div className={s.aviso}>
        <b>{conferir === 1 ? "Uma posição precisa de contagem ou revisão." :
          conferir ? conferir + " posições precisam de contagem ou revisão." : "Todas as posições têm contagem."}</b>
        <p>{modo === "consulta" ? "PDV limitado à consulta de estoque e ao registro de procura" :
            g.config.pdv && modo === "completo" ? "PDV habilitado" : "PDV desligado"}. Fila {g.config.fila ? "ativa" : "pausada"}.
          Bancada com {g.config.ocupadas} de {g.config.limite} vagas ocupadas.</p>
        <p>Sacolas sem entrega confirmada do aviso <b>{g.avisos.semEntrega}</b>.
          Com falha <b>{g.avisos.falhas}</b> ({g.avisos.pecas} peças). Retornos físicos pendentes <b>{g.avisos.voltar}</b>.
          Contatos da fila a revisar <b>{linhas.reduce((a, l) => a + (l.p?.contato ?? 0), 0)}</b>.</p>
        <div className={s.barra}><Link href="/equipe/pontos">Conferir pedidos</Link>
          <Link href="/equipe/procura">Ver procura por canal</Link></div>
      </div>
      <Analise />
      <h2>Saldo por peça e tamanho</h2>
      <p>O site usa as livres na loja mais as livres fora. O físico inclui também reservas, bloqueios e trânsito.
        Selecione uma peça para contar ou movimentar. O traço significa informação pendente.</p>
    </>}

    {aba === "loja" && <>
      <h2>Abastecimento da loja parceira</h2>
      <p>Quando o livre da loja chega ao mínimo, a sugestão completa o alvo com peças livres de fora e desconta as remessas.
        A coluna “Para o site” indica peças da loja já comprometidas com reservas online. Apenas a administração vê essa divisão.</p>
    </>}
    {aba === "producao" && <>
      <h2>Produção para o estoque geral</h2>
      <div className={s.barra}>
        <label>Ritmo de saída<select value={fator} onChange={e => variar(Number(e.target.value))}>
          <option value={0.8}>20% menor</option><option value={1}>Base</option><option value={1.2}>20% maior</option>
        </select></label>
        <label>Atraso dos lotes em dias<input type="number" min={0} max={180} value={atraso}
          onChange={e => atrasar(Math.min(180, Math.max(0, Math.trunc(Number(e.target.value)))))} /></label>
        <button onClick={() => { variar(1); atrasar(0); }}>Restaurar cenário</button>
      </div>
      <p>{fator !== 1 || atraso ? "Simulação em andamento. " : ""}O ritmo usa a hipótese cadastrada ou os pedidos ativos dos últimos 7 dias divididos por 7.
        O cálculo desconta a fila ainda sem oferta e considera entradas no fim do dia previsto até o prazo de produção.
        Lotes atrasados exigem revisão. Consultas indicam interesse e ficam separadas dos pedidos.</p>
      <p>“Urgentes” já faz parte de “Produzir”. Antecipar adianta peças de um lote existente. O traço indica falta de dados ou de prazo.
        Para ajustar as regras, selecione uma peça.</p>
    </>}
    {["geral","loja","producao"].includes(aba) && <>
      <div className={s.barra}>
        <label>Peça<select value={peca} onChange={e => selecionar(e.target.value)}><option value="">Todas</option>
          {CATALOGO.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Tamanho<select value={tamanho} onChange={e => escolher(e.target.value)}><option value="">Todos</option>
          {TAMANHOS.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className={s.check}><input type="checkbox" checked={apenas} onChange={e => filtrar(e.target.checked)} />Só alertas</label>
      </div>
      {procura === null && <p className={s.erro}>A leitura da procura está temporariamente indisponível.</p>}
      {!visiveis.length ? <p>Nenhuma posição com esses filtros.</p> :
        aba === "geral" ? <Tabela titulo="Saldo integral" colunas={["Peça", "Geral livre", "Loja", "Fora", "Reservas", "Bloqueios", "Trânsito", "Físico", "Fila¹", "Ofertas", "Avisos", "Procura 7d", "Faltas 7d"]}>
          {visiveis.map(l => <tr key={l.sku}>{rotulo(l)}
            <td>{l.p?.suspenso ? <strong>Recontar</strong> : l.livre == null ? "Sem contagem" : l.livre}</td>
            <td>{n(l.loja)}</td><td>{n(l.fora)}</td><td>{n(l.p?.reservado)}</td>
            <td>{l.p?.bloqueado_fora == null ? "—" : n(l.p.bloqueado_fora + (l.p.bloqueado_loja ?? 0))}</td>
            <td>{n(l.p?.transito)}</td><td>{n(l.fisico)}</td><td>{l.p?.aguardam ?? 0}</td><td>{l.p?.ofertadas ?? 0}</td>
            <td>{l.p?.interessados ?? 0}</td><td>{n(l.procura)}</td><td>{n(l.faltaram)}</td>
          </tr>)}
        </Tabela> : aba === "loja" ? <Tabela titulo="Abastecimento local" colunas={["Peça", "Loja livre", "Mínimo", "Alvo", "Em trânsito", "Fora livre", "Enviar", "Para o site", "Pedidos PDV 7d", "Situação"]}>
          {visiveis.map(l => <tr key={l.sku}>{rotulo(l)}
            <td>{n(l.loja)}</td><td>{n(l.p?.minimo_loja)}</td><td>{n(l.p?.alvo_loja)}</td>
            <td>{n(l.p?.transito)}</td><td>{n(l.fora)}</td><td>{l.repor ? <strong>{l.repor}</strong> : n(l.repor)}</td>
            <td>{l.p?.da_loja ?? 0}</td><td>{l.p?.pdv ?? 0}</td>
            <td>{l.loja === null ? "Conferir" : l.repor === null ? "Definir regras" : l.repor ? "Abastecer" :
              !l.baixo ? "Acima do mínimo" : (l.p?.transito ?? 0) > 0 ? "Conferir remessa" : "Revisar saldo geral"}</td>
          </tr>)}
        </Tabela> : <Tabela titulo="Necessidade de produção" colunas={["Peça", "Livre", "Fila¹", "Por dia", "Cobertura (d)", "Prazo (d)", "Lotes", "Atrasadas", "Falta em (d)", "Antecipar", "Rever trânsito", "Produzir", "Urgentes", "Pedidos 7d", "7d anteriores", "Pagas²", "Faltas 7d", "Trocas +", "Trocas −"]}>
          {visiveis.map(l => <tr key={l.sku}>{rotulo(l)}
            <td>{n(l.livre)}</td><td>{l.p?.aguardam ?? 0}</td><td>{n(l.ritmo, 2)}{l.p?.ritmo != null && " *"}</td>
            <td>{n(l.proj?.cobertura, 1)}</td><td>{n(l.p?.prazo_dias)}</td><td>{n(l.proj?.lotes)}</td>
            <td>{n(l.atrasadas)}</td><td>{l.proj ? l.proj.faltaEm ?? "Sem falta" : "—"}</td>
            <td>{n(l.proj?.antecipar)}</td><td>{n(l.proj?.conferirTransito)}</td>
            <td>{l.proj?.produzir ? <strong>{l.proj.produzir}</strong> : n(l.proj?.produzir)}</td>
            <td>{n(l.proj?.urgente)}</td><td>{l.pedidos}</td><td>{l.p?.anteriores ?? 0}</td><td>{l.p?.pagas ?? 0}</td>
            <td>{n(l.faltaram)}</td><td>{l.p?.devolvidas ?? 0}</td><td>{l.p?.substitutas ?? 0}</td>
          </tr>)}
        </Tabela>}
      {aba !== "loja" && <small>¹ A fila conta peças ainda sem oferta, incluindo contatos em pausa.
        {aba === "producao" && " ² Pagas entre os pedidos criados nos últimos 7 dias. O asterisco identifica o ritmo manual."}</small>}
    </>}
    {aba === "ajuste" && <>
      <label>Peça e tamanho<select value={alvo} onChange={e => definir(e.target.value)}>
        {linhas.map(l => <option value={l.sku} key={l.sku}>{nomeSku(l.sku)}</option>)}</select></label>
      <Contagem key={alvo + "/" + (registro.p?.versao ?? 0)} l={registro} />
    </>}
    {aba === "logistica" && <Logistica g={g} hoje={diaSP(new Date(g.agora))} />}
    {aba === "calendario" && <Configuracao g={g} avisos={avisos} modo={modo} />}
    {aba === "historico" && <Historico g={g} />}
    {aba === "listas" && <Listas g={g} linhas={linhas} />}
    {aba === "codigos" && <Codigos />}
  </>;
}
