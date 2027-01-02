import { redirect } from "next/navigation";
import { Cadastro, Acompanhamento } from "./candidatura";
import { Preparacao, Equipe, Disponibilidade } from "./gestao";
import { Carrinho } from "./carrinho";
import { destinoParceiro, estados, type Parceiro } from "@/lib/pontos/jornada";
import { getWhatsAppUrl } from "@/lib/constants";
import type { Saldos } from "@/lib/pontos/regras";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Formulario, QR, Leitor } from "../pontos/controles";
import { Grade } from "../pontos/grade";
import { sair } from "@/app/conta/acoes";
import { rede, usuario, todasVendas } from "@/lib/pontos/dados";
import {
  adminConfigurado,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/config-publica";
import { formatBRL } from "@/data/catalogo";
import { situacoes } from "@/lib/pontos/regras";

export type Props = {
  searchParams: Promise<{ etapa?: string; equipe?: string }>;
};

export async function Area({
  pagina,
  searchParams,
}: Props & { pagina?: string }) {
  const user = await usuario("/parceiro");
  const busca = await searchParams;
  if (!adminConfigurado() || !user.phone_confirmed_at)
    return (
      <AppShell>
        <main className="pontos">
          <h1>Área do parceiro</h1>
          <p>
            {!adminConfigurado()
              ? "A gestão precisa configurar o acesso à central."
              : "Entre com um WhatsApp verificado."}
          </p>
          <form action={sair}>
            <button>Sair da conta</button>
          </form>
        </main>
      </AppShell>
    );
  const db = createSupabaseAdminClient();
  const { data: proprio, error } = await db
    .from("ponto")
    .select("*")
    .eq("dono", user.id)
    .maybeSingle();
  const equipe = await db
    .from("ponto_atendente")
    .select("ponto")
    .eq("telefone", user.phone?.replace(/\D/g, "") ?? "")
    .maybeSingle();
  if (error || equipe.error)
    return (
      <AppShell>
        <main className="pontos">
          <h1>Área do parceiro</h1>
          <p>
            Não foi possível consultar o cadastro. Tente novamente mais tarde.
          </p>
        </main>
      </AppShell>
    );
  const outro =
    equipe.data && (busca.equipe === "1" || !proprio)
      ? (
          await db
            .from("ponto")
            .select("id,nome,estado,amostras,diario,capacidade")
            .eq("id", equipe.data.ponto)
            .in("estado", ["ativo", "pausado", "saida"])
            .maybeSingle()
            .throwOnError()
        ).data
      : null;
  const p = proprio as Parceiro | null;
  const destino = outro ? "painel" : destinoParceiro(p?.estado);
  if (pagina !== destino)
    redirect("/parceiro/" + destino + (outro ? "?equipe=1" : ""));
  const contato = getWhatsAppUrl("Preciso de ajuda com o meu ponto parceiro.");
  return (
    <AppShell>
      <main className="pontos">
        <span className="uj-kicker">
          Área do parceiro · {outro ? "Atendente" : "Responsável"}
        </span>
        {proprio && equipe.data && (
          <Link href={outro ? "/parceiro" : "/parceiro?equipe=1"}>
            {outro ? "Meu comércio" : "Entrar como atendente"}
          </Link>
        )}
        {outro ? (
          <Balcao p={outro} dono={false} saldos={(await rede("familia")).saldos} />
        ) : destino === "cadastro" ? (
          <Cadastro p={p ?? undefined} etapa={busca.etapa} />
        ) : p && destino === "acompanhamento" ? (
          <Acompanhamento p={p} />
        ) : (
          p && (
            <>
              {p.estado === "preparo" ? (
                <>
                  <Preparacao p={p} />
                  <Disponibilidade p={p} pendencias={0} />
                </>
              ) : (
                <Balcao p={p} dono saldos={(await rede("familia")).saldos} />
              )}
              <Equipe p={p} />
            </>
          )
        )}
        {contato !== "#" && <a href={contato}>Falar com a central</a>}
        <form action={sair}>
          <button className="secundario">Sair da conta</button>
        </form>
      </main>
    </AppShell>
  );
}

type Basico = Pick<
  Parceiro,
  "id" | "nome" | "estado" | "amostras" | "diario" | "capacidade"
>;
async function Balcao(
  props: ({ dono: true; p: Parceiro } | { dono: false; p: Basico }) & {
    saldos: Saldos;
  },
) {
  const { p, dono, saldos } = props;
  const db = createSupabaseAdminClient();
  const vendas = await todasVendas((inicio, fim) =>
    db
      .from("venda_ponto")
      .select("id,estado,indicada,comissao,entregue,pacotes,recebidos")
      .eq("ponto", p.id)
      .in("estado", ["pagamento", "rota", "disponivel", "entregue"])
      .order("criado", { ascending: false })
      .order("id")
      .range(inicio, fim)
      .throwOnError(),
  );
  const { data: trocas } = await db
    .from("troca_ponto")
    .select("venda,estado")
    .eq("ponto", p.id)
    .in("estado", ["solicitada", "recebida"])
    .throwOnError();

  const guardados =
    vendas
      .filter((v) => v.estado !== "entregue")
      .reduce((s, v) => s + v.recebidos.length, 0) +
    trocas.filter((t) => t.estado === "recebida").length;
  const pendencias =
    vendas.filter((v) => v.estado !== "entregue").length + trocas.length;
  return (
    <>
      <small>{estados[p.estado]}</small>
      <h1>{p.nome}</h1>
      <section>
        <h2>{guardados} volumes no ponto</h2>
        <p>
          {vendas.filter((v) => v.estado === "rota").length} pedidos a caminho ·{" "}
          {vendas.filter((v) => v.estado === "disponivel").length} aguardando
          retirada
        </p>
        {p.capacidade && (
          <p>
            Capacidade declarada · {p.capacidade} no local e {p.diario} entradas
            por dia
          </p>
        )}
        <p>Grade de prova · {p.amostras}</p>
        {dono && (
          <strong>
            {formatBRL(vendas.reduce((a, v) => a + v.comissao, 0))} em créditos
            acumulados
          </strong>
        )}
      </section>
      {props.dono && <Disponibilidade p={props.p} pendencias={pendencias} />}
      <section>
        <h2>Receber pacotes</h2>
        <p>
          Leia cada etiqueta. O último pacote do pedido libera o aviso à
          família.
        </p>
        <Leitor ponto={p.id} />
      </section>
      {(["entregar", "receberTroca"] as const).map((a) => (
        <section key={a}>
          <h2>
            {a === "entregar" ? "Entregar pedido completo" : "Receber troca"}
          </h2>
          <p>
            {a === "entregar"
              ? "Confira todos os pacotes antes de confirmar."
              : "Confira a embalagem e a etiqueta da peça."}
          </p>
          <Formulario
            acao={a}
            campos={{ ponto: p.id }}
            confirmar={
              a === "entregar"
                ? "Todos os pacotes do pedido selecionado estão com a família?"
                : "Peças embaladas e com as etiquetas?"
            }
            rotulo={a === "entregar" ? "Confirmar entrega" : "Registrar troca"}
          >
            <label>
              Número do pedido
              <select name="venda" required defaultValue="">
                <option value="">Selecione o número</option>
                {a === "entregar"
                  ? vendas
                      ?.filter((v) => v.estado === "disponivel")
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          #{v.id.slice(0, 8)} · {v.pacotes.length} pacote(s)
                        </option>
                      ))
                  : trocas
                      ?.filter((t) => t.estado === "solicitada")
                      .map((t) => (
                        <option key={t.venda} value={t.venda}>
                          #{t.venda.slice(0, 8)}
                        </option>
                      ))}
              </select>
            </label>
            <label>
              Código da família
              <input name="codigo" minLength={10} maxLength={10} required />
            </label>
          </Formulario>
        </section>
      ))}
      <section>
        <h2>Movimentação</h2>
        {vendas?.map((v) => (
          <div key={v.id} className="linha">
            <b>#{v.id.slice(0, 8)}</b>
            <span>
              {situacoes[v.estado as keyof typeof situacoes]} ·{" "}
              {v.recebidos.length}/{v.pacotes.length} pacotes
            </span>
            {dono && (
              <span>
                {v.indicada ? "5%" : "R$ 4/pacote"} · {formatBRL(v.comissao)}
              </span>
            )}
          </div>
        ))}
        {trocas?.map((t) => (
          <p key={t.venda}>
            Troca #{t.venda.slice(0, 8)} · {t.estado}
          </p>
        ))}
      </section>
      {p.estado === "ativo" && (
        <section>
          <h2>Seu link de vendas</h2>
          <p>
            Compartilhe com a família ou mostre o QR para ela comprar no próprio
            celular e retirar aqui.
          </p>
          <QR valor={siteUrl() + "/p/" + p.id} link />
          <Carrinho link={siteUrl() + "/p/" + p.id} saldos={saldos} />
        </section>
      )}

      <Grade saldos={saldos} />
    </>
  );
}
