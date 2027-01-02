"use client";

import type { ModoBalcao } from "@/lib/estoque/balcao";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TAMANHOS, formatBRL } from "@/data/catalogo";
import { nomeSku, type Gestao, type Linha } from "@/lib/estoque/planejamento";
import { movimentar } from "./acoes";
import s from "./estoque.module.css";

export const instante = (iso: string) => new Date(iso).toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
export const dia = (d: string) => d.split("-").reverse().join("/");

function Registro({ acao, campos, rotulo, children, bloqueado = false }: {
  acao: string; campos?: Record<string, string | number>; rotulo: string; children: ReactNode; bloqueado?: boolean;
}) {
  const router = useRouter();
  const tentativa = useRef<{ id: string; chave: string } | null>(null);
  const enviando = useRef(false);
  const [ocupado, marcar] = useState(false);
  const [aviso, avisar] = useState<{ texto: string; ok: boolean } | null>(null);
  async function enviar(f: HTMLFormElement) {
    if (enviando.current || bloqueado) return;
    const dados = new FormData(f);
    const chave = JSON.stringify(Array.from(dados.entries()));
    if (tentativa.current && tentativa.current.chave !== chave) {
      avisar({ texto: "Confira o registro anterior no histórico e atualize a página antes de mudar os dados.", ok: false });
      return;
    }
    enviando.current = true;
    marcar(true);
    avisar(null);
    try {
      tentativa.current ??= { id: crypto.randomUUID(), chave };
      const r = await movimentar(tentativa.current.id, dados);
      if (!r.repetir) tentativa.current = null;
      avisar({ texto: r.mensagem, ok: r.ok });
      if (r.ok) { f.reset(); router.refresh(); }
    } catch {
      avisar({ texto: "Sem confirmação. Repita com os mesmos dados para evitar uma baixa duplicada.", ok: false });
    } finally {
      enviando.current = false;
      marcar(false);
    }
  }
  return <form className={s.form} onSubmit={e => { e.preventDefault(); void enviar(e.currentTarget); }}>
    <input name="acao" type="hidden" value={acao} />
    {Object.entries(campos ?? {}).map(([k, v]) => <input key={k} name={k} type="hidden" value={v} />)}
    <fieldset disabled={ocupado || bloqueado}>
      {children}
      <button className={s.primario} type="submit">{ocupado ? "Registrando…" : rotulo}</button>
    </fieldset>
    {aviso && <p role="status" className={aviso.ok ? s.ok : s.erro}>{aviso.texto}</p>}
  </form>;
}

function Numero({ nome = "qtd", titulo = "Quantidade", atual, minimo = 1, maximo = 1000000 }: {
  nome?: string; titulo?: string; atual?: number | null; minimo?: number; maximo?: number;
}) {
  return <label>{titulo}<input required type="number" inputMode="numeric" min={minimo} max={maximo}
    name={nome} defaultValue={atual ?? ""} /></label>;
}
function Motivo() {
  return <label>Motivo<input name="motivo" minLength={3} required maxLength={160} placeholder="Sem dados pessoais" /></label>;
}
function Local() {
  return <label>Local<select required name="local" defaultValue="">
    <option value="" disabled>Escolha</option><option value="loja">Loja</option><option value="fora">Fora</option>
  </select></label>;
}
function Conferi({ children }: { children: ReactNode }) {
  return <label className={s.check}><input type="checkbox" name="conferido" value="sim" required />{children}</label>;
}
function Prevista({ valor }: { valor?: string }) {
  return <label>Data prevista<input type="date" name="prevista" defaultValue={valor} required /></label>;
}

export function Contagem({ l }: { l: Linha }) {
  const { p, sku, livre } = l;
  const atual = { sku, versao: p?.versao ?? 0 };
  return <>
    <section className={s.bloco}>
      <h2>{nomeSku(sku)}</h2>
      <p>{p?.suspenso ? "Suspenso por divergência. Confira os compromissos e conte novamente." :
        p?.contado_em ? "Última contagem em " + instante(p.contado_em) + "." : "Sem contagem por local."}</p>
      {p?.saldo != null && <p>Livres no sistema <b>{p.saldo}</b>, incluindo <b>{p.loja}</b> na loja.
        Reservadas <b>{p.reservado}</b>, incluindo <b>{p.reservado_loja}</b> na loja.
        Bloqueadas na loja <b>{p.bloqueado_loja}</b> e fora <b>{p.bloqueado_fora}</b>. Em trânsito <b>{p.transito}</b>.</p>}
      <p>Conte as peças aptas em cada local, incluindo as reservadas sem pagamento e as bloqueadas.
        Exclua pagas, avariadas e em trânsito. Uma contagem inferior aos compromissos suspende a variação.</p>
      <Registro acao="contar" campos={atual} rotulo="Registrar contagem">
        <Numero nome="loja" titulo="Físico na loja" minimo={0} />
        <Numero nome="fora" titulo="Físico fora da loja" minimo={0} />
        <Motivo />
      </Registro>
    </section>
    {livre !== null && <>
      <section className={s.bloco}>
        <h2>Regras para {nomeSku(sku)}</h2>
        <p>O mínimo da loja dispara a reposição até o alvo. A segurança é a folga desejada no total.
          Deixe o ritmo vazio para usar os pedidos dos últimos 7 dias. Zero é um cenário sem novas saídas.</p>
        <Registro acao="politica" campos={atual} rotulo="Salvar regras">
          <Numero nome="minimo" titulo="Mínimo na loja" minimo={0} atual={p?.minimo_loja} />
          <Numero nome="alvo" titulo="Alvo na loja" minimo={0} atual={p?.alvo_loja} />
          <Numero nome="seguranca" titulo="Segurança geral" minimo={0} atual={p?.seguranca} />
          <Numero nome="prazo" titulo="Prazo em dias" maximo={180} atual={p?.prazo_dias} />
          <label>Peças por dia<input type="number" inputMode="decimal" min={0} max={999999.99} step="0.01"
            name="ritmo" placeholder="Automático" defaultValue={p?.ritmo ?? ""} /></label>
        </Registro>
      </section>
      <section className={s.bloco}>
        <h2>Abastecer a loja</h2>
        <p>Há {l.fora} livres fora da loja. A remessa fica indisponível até a confirmação física do recebimento.</p>
        <Registro acao="enviar" campos={{ sku }} rotulo="Confirmar saída" bloqueado={!l.fora}>
          <Numero maximo={l.fora ?? 0} atual={l.repor || undefined} /><Prevista />
          <label className={s.check}><input type="checkbox" required />A remessa já saiu</label>
        </Registro>
      </section>
      <section className={s.bloco}>
        <h2>Programar produção</h2>
        <p>Registre um lote aprovado pela fábrica. Só a entrada conferida aumenta o saldo livre.</p>
        <Registro acao="produzir" campos={{ sku }} rotulo="Abrir lote">
          <Numero /><Prevista /><label className={s.check}><input type="checkbox" required />Lote aprovado</label>
        </Registro>
      </section>
      <details className={s.bloco}>
        <summary>Bloqueios, trocas, retorno e divergências</summary>
        {["bloquear","desbloquear"].map(a => <Registro key={a} acao={a} campos={{ sku }}
          rotulo={a === "bloquear" ? "Bloquear" : "Desbloquear"}><Local /><Numero /><Motivo /></Registro>)}
        <Registro acao="troca" campos={{ sku }} rotulo="Registrar troca">
          <Local /><Numero /><label>Novo tamanho<select name="novo" required defaultValue="">
            <option disabled value="">Escolha</option>
            {TAMANHOS.filter(t => t !== l.tamanho).map(t => <option key={t} value={l.peca + ":" + t}>{t}</option>)}
          </select></label><Motivo /><Conferi>Recebi e aprovei a devolução de {nomeSku(sku)}</Conferi>
        </Registro>
        <Registro acao="recolher" campos={{ sku }} rotulo="Registrar retorno da loja">
          <Numero /><Motivo /><Conferi>As peças já voltaram da loja</Conferi>
        </Registro>
        <Registro acao="suspender" campos={{ sku }} rotulo="Suspender até recontar"><Motivo /></Registro>
      </details>
    </>}
  </>;
}

export function Logistica({ g, hoje }: { g: Gestao; hoje: string }) {
  return <>
    <section className={s.bloco}>
      <h2>Remessas a caminho da loja</h2>
      {!g.remessas.length && <p>Nenhuma remessa em trânsito.</p>}
      {g.remessas.map(r => <details key={r.id}>
        <summary>{nomeSku(r.sku)} · {r.qtd} un. · {dia(r.prevista)} {r.prevista < hoje && " (atrasada)"}</summary>
        <p>Remessa {r.id.slice(0, 8)}. Se houver diferença, mantenha em trânsito até a conferência.</p>
        <Registro acao="receber" campos={{ ref: r.id }} rotulo="Confirmar na loja">
          <Numero titulo="Total recebido" maximo={r.qtd} /><Conferi>Conferi na loja</Conferi>
        </Registro>
        <Registro acao="devolver_remessa" campos={{ ref: r.id }} rotulo="Voltar ao saldo de fora">
          <Numero titulo="Total devolvido" maximo={r.qtd} /><Motivo /><Conferi>Retorno físico conferido</Conferi>
        </Registro>
      </details>)}
    </section>
    <section className={s.bloco}>
      <h2>Lotes em andamento</h2>
      <p>{g.prazoReal == null ? "Sem lotes concluídos nos últimos 30 dias." :
        "Prazo médio de produção nos últimos 30 dias de " + g.prazoReal.toLocaleString("pt-BR") + " dias."}</p>
      {!g.lotes.length && <p>Nenhum lote em produção.</p>}
      {g.lotes.map(l => <details key={l.id + "/" + l.qtd + "/" + l.prevista + "/" + l.etapa}>
        <summary>{nomeSku(l.sku)} · {l.qtd} pendentes · {dia(l.prevista)} {l.prevista < hoje && " (atrasado)"}</summary>
        <p>Lote {l.id.slice(0, 8)}, iniciado em {instante(l.inicio)}. Aceita entrada parcial.</p>
        <Registro acao="receber_lote" campos={{ ref: l.id }} rotulo="Receber lote">
          <Numero titulo="Aptas conferidas" maximo={l.qtd} /><Conferi>Entrada física fora da loja</Conferi>
        </Registro>
        <Registro acao="alterar_lote" campos={{ ref: l.id }} rotulo="Alterar lote">
          <label>Etapa<select name="etapa" defaultValue={l.etapa}>
            <option value="corte">Corte</option><option value="costura">Costura</option>
            <option value="acabamento">Acabamento</option><option value="expedicao">Expedição</option>
            <option value="cancelada">Cancelar o restante</option>
          </select></label><Prevista valor={l.prevista} /><Motivo />
        </Registro>
      </details>)}
    </section>
    <section className={s.bloco}>
      <h2>Conferência do caixa da loja</h2>
      <p>Até 100 registros recentes, com retenções primeiro. Só estorne após conferir a devolução e o acerto financeiro.</p>
      {!g.caixa.length && <p>Sem vendas ou retenções para conferir.</p>}
      {g.caixa.map(v => <details key={v.id}>
        <summary>{v.estado === "retida" ? "A conferir" : "Vendida"} · {instante(v.criado)} · {formatBRL(v.total)} · {v.id.slice(0, 8)}</summary>
        <p>{v.itens.map(i => i.qty + " × " + nomeSku(i.sku)).join(", ")}</p>
        {v.estado === "vendida" ? <Registro acao="estornar_pdv" campos={{ ref: v.id }} rotulo="Reintegrar venda completa">
          <Motivo /><Conferi>Acerto financeiro e todas as peças conferidos</Conferi>
        </Registro> : <p>O operador deve conferir o recebimento no caixa. A retenção continua protegida.</p>}
      </details>)}
    </section>
  </>;
}

export function Configuracao({ g, avisos, modo }: { g: Gestao; avisos: boolean; modo: ModoBalcao }) {
  return <>
    <section className={s.bloco}>
      <h2>Expediente para retirada</h2>
      <p>Horário de Brasília. Programe até 91 dias por vez. Uma oferta usa duas horas de loja aberta.
        A guarda começa após a entrega do aviso e termina no fechamento do próximo dia de atendimento.</p>
      <Registro acao="expediente" rotulo="Cadastrar expediente">
        <label>De<input type="date" name="de" required /></label><label>Até<input type="date" name="ate" required /></label>
        <label>Abertura<input type="time" name="abre" required /></label><label>Fechamento<input type="time" name="fecha" required /></label>
        {["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].map((d,i) => <label className={s.check} key={d}>
          <input name="dias" type="checkbox" value={i + 1} />{d}</label>)}
      </Registro>
      <Registro acao="fechar_dia" rotulo="Marcar como fechado">
        <label>Exceção ou feriado<input name="de" type="date" required /></label><Conferi>Fechado nesta data</Conferi>
      </Registro>
      <details><summary>Próximos dias cadastrados ({g.expediente.length})</summary>
        {g.expediente.map(h => <p key={h.dia}>{dia(h.dia)} das {instante(h.abertura).slice(-5)} às {instante(h.fechamento).slice(-5)}</p>)}
      </details>
    </section>
    <section className={s.bloco}>
      <h2>Controle de abertura</h2>
      <p>Vagas comprometidas na bancada <b>{g.config.ocupadas} de {g.config.limite}</b>. Vendas do site no banco {g.config.ativo ? "abertas" : "fechadas"}.</p>
      {!avisos && <p>A fila exige separação e modelos de mensagem configurados no servidor. Os novos avisos estão desligados.</p>}
      <Registro acao="fila" campos={{ ativa: String(!g.config.fila) }} rotulo={g.config.fila ? "Pausar fila" : "Abrir fila"}
        bloqueado={!g.config.fila && (!avisos || !g.config.ativo || !g.config.limite)}>
        <Conferi>Conferi os horários, os avisos e as vagas</Conferi>
      </Registro>
      {modo === "desligado" && <p>O servidor do caixa ainda não está conectado.</p>}
      {modo === "consulta" && <p>O Apontamento pode consultar o saldo da loja e registrar a procura. As vendas e movimentações do caixa estão bloqueadas.</p>}
      <Registro acao="habilitar_pdv" campos={{ ativo: String(!g.config.pdv) }}
        rotulo={g.config.pdv ? "Pausar PDV" : "Habilitar PDV"} bloqueado={modo !== "completo" && !g.config.pdv}>
        <Conferi>Conferi o depósito, os códigos e o saldo físico da loja</Conferi>
      </Registro>
    </section>
  </>;
}
