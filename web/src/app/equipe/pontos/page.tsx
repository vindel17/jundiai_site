import Link from "next/link";
import { Pagamento } from "./pagamento";
import { Analise } from "./analise";
import { estados, type Parceiro } from "@/lib/pontos/jornada";
import { contarReservasPorEscola } from "@/lib/reserva/cobertura-consulta";
import { acessoMetricas } from "../acesso";
import { NavAdmin, NegadoAdmin } from "../nav-admin";
import { Formulario, QR, Imprimir } from "@/app/pontos/controles";
import { Grade } from "@/app/pontos/grade";
import {
  adminConfigurado,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { rede, todasVendas } from "@/lib/pontos/dados";
import { situacoes, type Linha } from "@/lib/pontos/regras";
import { formatBRL } from "@/data/catalogo";

export default async function Gestao() {
  const acesso = await acessoMetricas("/equipe/pontos");
  if (!acesso.ok)
    return <NegadoAdmin titulo="Pontos parceiros" aviso={acesso.aviso} />;
  const { saldos, reservados, direto, erro, agora, porLocal } = await rede();
  if (!adminConfigurado() || erro)
    return (
      <NegadoAdmin
        titulo="Pontos parceiros"
        aviso="Confira a chave de serviço do Supabase e as migrações até 0023."
      />
    );
  const db = createSupabaseAdminClient();
  const { error: pendente } = await db
    .from("ponto_documento")
    .select("ponto")
    .limit(1);
  if (pendente)
    return (
      <NegadoAdmin
        titulo="Pontos parceiros"
        aviso="Confira a migração 0022 e o acesso aos documentos."
      />
    );
  const [reservas, docs, historico] = await Promise.all([
    contarReservasPorEscola(),
    todasVendas((i, f) =>
      db
        .from("ponto_documento")
        .select("ponto,tipo")
        .order("ponto")
        .order("tipo")
        .range(i, f)
        .throwOnError(),
    ),
    db
      .from("ponto_evento")
      .select("ponto,autor,acao,criado,estado,detalhe")
      .order("criado", { ascending: false })
      .limit(500)
      .throwOnError(),
  ]);
  const [{ data: pontos }, vendas, { data: trocas }, { data: avisos }] =
    await Promise.all([
      db
        .from("ponto")
        .select("*")
        .neq("estado", "rascunho")
        .order("atualizado")
        .throwOnError(),
      todasVendas((inicio, fim) =>
        db
          .from("venda_ponto")
          .select(
            "id,ponto,criado,estado,total,aluno,escola,telefone,itens,indicada,comissao,pacotes,recebidos,canal,frete,expira_em,conferencia_em,expirou_em",
          )
          .order("criado", { ascending: false })
          .order("id")
          .range(inicio, fim)
          .throwOnError(),
      ),
      db
        .from("troca_ponto")
        .select("*")
        .in("estado", ["solicitada", "recebida"])
        .throwOnError(),
      db
        .from("aviso_ponto")
        .select("venda,sku,tentativa")
        .is("enviado", null)
        .throwOnError(),
    ]);
  const diretas = vendas.filter(v => !v.ponto);
  const pendentes = vendas.filter(v => v.estado === "pagamento");
  const somar = (q: Record<string, number>) => Object.values(q).reduce((s, n) => s + n, 0);
  function situacaoVenda(v: typeof vendas[number]) {
    if (v.expirou_em) return "Prazo expirado";
    if (v.estado === "pagamento" && v.conferencia_em) return "Em conferência";
    return situacoes[v.estado as keyof typeof situacoes];
  }
  const fila = (pontos as Parceiro[]).filter((p) =>
    ["saida", "cadastro", "preparo"].includes(p.estado),
  );
  return (
    <main className="pontos" id="conteudo">
      <h1>Estoque, pedidos e pontos</h1>
      <NavAdmin atual="/equipe/pontos" />
      <section>
        <h2>Acompanhamento · {fila.length}</h2>
        {!fila.length && (
          <p>Nenhuma solicitação em análise, preparação ou encerramento.</p>
        )}
        {fila.map((p) => (
          <a key={p.id} href={"#p-" + p.id}>
            {p.nome} ·{" "}
            {p.coleta && p.estado === "saida"
              ? "Coleta solicitada"
              : estados[p.estado]}{" "}
            · {p.bairro}
          </a>
        ))}
      </section>
      <section>
        <h2>WhatsApp</h2>
        <p>
          {
            avisos.filter(
              (a) =>
                a.venda &&
                vendas.some(
                  (v) => v.id === a.venda && v.estado === "disponivel",
                ),
            ).length
          }{" "}
          avisos de retirada pendentes · {avisos.filter((a) => a.sku).length}{" "}
          inscrições de estoque
        </p>
        {(!process.env.WHATSAPP_RETIRADA_TEMPLATE ||
          !process.env.WHATSAPP_ESTOQUE_TEMPLATE) && (
          <p className="alerta">
            Configure os modelos de retirada e reposição do WhatsApp.
          </p>
        )}
        {!process.env.WHATSAPP_PARCEIRO_TEMPLATE && (
          <p>
            Configure o modelo de WhatsApp do parceiro para enviar avisos de
            cadastro.
          </p>
        )}
        <p>
          As tentativas ficam espaçadas por 5 minutos para pedidos e 10 minutos
          para cadastros.
        </p>
        <Formulario
          acao="reenviar"
          rotulo="Processar fila de avisos"
          sucesso="Lote processado. Confira as pendências."
        />
      </section>
      <section>
        <h2>Estoque e reservas</h2>
        {porLocal ? <Link href="/equipe/estoque">Conferir os locais, remessas, reservas e produção</Link> : <b>{somar(saldos) + somar(reservados)} peças em estoque · {somar(reservados)} reservadas · {somar(saldos)} livres</b>}
        <p>{pendentes.length} pedidos aguardando pagamento, incluindo {pendentes.filter(v => v.conferencia_em).length} em conferência.</p>
        {direto ? <p>Reservas ativas para entrega em casa e retirada na loja.</p> : (
          <>
            <p>Lance e confira o estoque físico antes de ativar. Tamanhos sem saldo ficarão indisponíveis para compra.</p>
            <Formulario acao="abrir_estoque" rotulo="Ativar reservas para entrega e loja"
              confirmar="Todo o estoque inicial foi conferido? A ativação vale para todas as peças." />
          </>
        )}
        <p>O prazo é de 30 minutos. Antes de cobrar, inicie a conferência para garantir as peças até a confirmação ou o cancelamento.</p>
      </section>
      {!porLocal && <Grade saldos={saldos} reservados={reservados} gestao />}
      <section>
        <h2>Entrega em casa e retirada na loja</h2>
        {!diretas.length && <p>Nenhum pedido registrado.</p>}
        {diretas.map(v => (
          <details key={v.id}>
            <summary>#{v.id.slice(0, 8)} · {v.canal === "casa" ? "Casa" : "Loja"} · {situacaoVenda(v)} · {formatBRL(v.total)}</summary>
            <p>{v.aluno} · {v.escola} · +{v.telefone}</p>
            {v.itens.map((i: Linha) => <p key={i.sku}>{i.qty} × {i.nome} · Tam. {i.tamanho}</p>)}
            {!!v.frete && <p>Frete incluído · {formatBRL(v.frete)}</p>}
            {v.estado === "pagamento" && <Pagamento venda={v} agora={agora} />}
            {v.estado === "rota" && <Formulario acao="finalizar_direto" campos={{ venda: v.id }}
              rotulo="Concluir entrega" confirmar="A família já recebeu o pedido?" />}
          </details>
        ))}
      </section>
      <h2>Comércios e pedidos</h2>
      {!pontos.length && <p>Ainda não há cadastros.</p>}
      {(pontos as Parceiro[]).map((p) => {
        const pedidos = vendas.filter((v) => v.ponto === p.id);
        const ativos = pedidos.filter(
          (v) => !["cancelado", "entregue"].includes(v.estado),
        );
        const devolucoes = trocas.filter((t) => t.ponto === p.id);
        return (
          <article id={"p-" + p.id} key={p.id}>
            <small>
              {estados[p.estado]} · {p.bairro}
            </small>
            <h2>{p.nome}</h2>
            <p>
              {p.endereco} · {p.horario} · +{p.telefone}
            </p>
            <p>
              {ativos.length} pedidos em aberto · {devolucoes.length} trocas ·{" "}
              {formatBRL(pedidos.reduce((a, v) => a + v.comissao, 0))}{" "}
              acumulados
            </p>
            <Analise
              p={p}
              docs={docs.filter((d) => d.ponto === p.id).map((d) => d.tipo)}
              eventos={historico.data.filter((e) => e.ponto === p.id)}
              reservas={reservas}
            />
            {["pausado", "ativo"].includes(p.estado) && (
              <Formulario
                acao="ativar"
                campos={{ ponto: p.id }}
                rotulo="Atualizar amostras"
              >
                <label>
                  Grade entregue para prova
                  <input
                    name="amostras"
                    required
                    minLength={2}
                    maxLength={500}
                    defaultValue={p.amostras}
                    placeholder="Ex. Camisetas 4 a 16, calças 6 a 14"
                  />
                </label>
              </Formulario>
            )}
            {p.estado === "saida" &&
              (!ativos.length && !devolucoes.length ? (
                <Formulario
                  acao="encerrar"
                  rotulo="Concluir saída"
                  campos={{ ponto: p.id }}
                />
              ) : (
                <p>Resolva as pendências para concluir a saída.</p>
              ))}
            {devolucoes.map((t) => (
              <section key={t.id}>
                <b>
                  Troca {t.estado} · #{t.venda.slice(0, 8)}
                </b>
                <p>
                  {t.descricao} ·{" "}
                  {vendas.find((v) => v.id === t.venda)?.telefone}
                </p>
                <Formulario
                  acao={t.estado === "recebida" ? "concluir" : "desistir"}
                  campos={{ venda: t.venda, ponto: p.id }}
                  rotulo={
                    t.estado === "recebida"
                      ? "Confirmar troca resolvida"
                      : "Cancelar solicitação"
                  }
                  confirmar="A resolução foi combinada com a família?"
                />
              </section>
            ))}
            {pedidos.map((v) => (
              <details key={v.id}>
                <summary>
                  #{v.id.slice(0, 8)} ·{" "}
                  {situacaoVenda(v)} ·{" "}
                  {formatBRL(v.total)}
                </summary>
                <p>
                  {v.aluno} · {v.escola} · +{v.telefone}
                </p>
                {v.itens.map((l: Linha) => (
                  <p key={l.sku}>
                    {l.qty} × {l.nome} · Tam. {l.tamanho}
                  </p>
                ))}
                <p>
                  {v.indicada ? "Link do ponto · 5%" : "Site · R$ 4 por pacote"}{" "}
                  · Crédito {formatBRL(v.comissao)}
                </p>
                {v.estado === "pagamento" && <Pagamento venda={v} agora={agora} />}
                {v.estado === "rota" && <Imprimir />}
                {v.estado === "rota" &&
                  v.pacotes.map((q: string, i: number) => (
                    <div key={q} className="etiqueta">
                      <b>
                        #{v.id.slice(0, 8)} · {p.nome} · {i + 1}/
                        {v.pacotes.length}
                      </b>
                      <QR valor={q} />
                      {v.recebidos.includes(q) && "Recebido"}
                    </div>
                  ))}
              </details>
            ))}
          </article>
        );
      })}
    </main>
  );
}
