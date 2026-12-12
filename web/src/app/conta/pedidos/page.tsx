import Link from "next/link";
import { Formulario } from "@/app/pontos/controles";
import { Seletor } from "@/app/pontos/retirada";
import { rede, usuario } from "@/lib/pontos/dados";
import {
  adminConfigurado,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { getWhatsAppUrl } from "@/lib/constants";
import { formatBRL } from "@/data/catalogo";
import { situacoes, type Linha } from "@/lib/pontos/regras";

export default async function Pedidos() {
  const user = await usuario("/conta/pedidos");
  const { pontos, erro } = await rede();
  if (!adminConfigurado() || erro)
    return <p>Consulta de pedidos indisponível no momento.</p>;
  const db = createSupabaseAdminClient();
  const { data: vendas } = await db
    .from("venda_ponto")
    .select("*")
    .eq("familia", user.id)
    .order("criado", { ascending: false })
    .throwOnError();
  const { data: trocas } = await db
    .from("troca_ponto")
    .select("*")
    .eq("familia", user.id)
    .order("criado", { ascending: false })
    .throwOnError();
  const ids = [
    ...new Set([...vendas.map((v) => v.ponto), ...trocas.map((t) => t.ponto)]),
  ];
  const locais = ids.length
    ? (
        await db
          .from("ponto")
          .select("id,nome,endereco,horario,bairro")
          .in("id", ids)
          .throwOnError()
      ).data
    : [];
  return (
    <main className="pontos">
      <h1>Pedidos nos pontos</h1>
      <Link href="/pontos">Encontrar um ponto parceiro</Link>
      {!vendas.length && (
        <p>Você ainda não fez pedidos para retirar nos pontos.</p>
      )}
      {vendas.map((v) => {
        const p = locais.find((p) => p.id === v.ponto);
        const t = trocas.find((t) => t.venda === v.id);
        const destino = locais.find((p) => p.id === t?.ponto);
        const aberto = t && ["solicitada", "recebida"].includes(t.estado);
        const wa = getWhatsAppUrl(
          "Quero combinar o pagamento do pedido #" +
            v.id +
            " para retirar em " +
            p?.nome +
            ". Total " +
            formatBRL(v.total),
        );
        return (
          <article key={v.id}>
            <small>
              #{v.id.slice(0, 8)} ·{" "}
              {situacoes[v.estado as keyof typeof situacoes]}
            </small>
            <h2>{p?.nome}</h2>
            <p>
              {p?.endereco} · {p?.bairro} · {p?.horario}
            </p>
            {v.itens.map((l: Linha) => (
              <p key={l.sku}>
                {l.qty} × {l.nome} · Tam. {l.tamanho}
              </p>
            ))}
            <strong>{formatBRL(v.total)}</strong>
            {v.estado === "pagamento" && (
              <>
                <p>
                  Pedido registrado. Combine o pagamento com a central para
                  confirmar o estoque e iniciar a separação.
                </p>
                {wa !== "#" ? (
                  <a className="principal" href={wa}>
                    Combinar pagamento no WhatsApp
                  </a>
                ) : (
                  <p>Contato pelo WhatsApp indisponível no momento.</p>
                )}
                <Formulario
                  acao="cancelar"
                  rotulo="Cancelar pedido"
                  campos={{ ponto: v.ponto, venda: v.id }}
                  confirmar="Cancelar este pedido?"
                />
              </>
            )}
            {v.estado === "rota" && (
              <p>
                Previsão de 1 dia útil após o pagamento. Aguarde o WhatsApp
                antes de ir ao ponto.
              </p>
            )}
            {v.estado === "disponivel" && (
              <p>
                Mostre o código <strong>{v.retirada}</strong> ao receber{" "}
                {v.pacotes.length} pacote(s).
              </p>
            )}
            {t && (
              <p>
                Troca {t.estado} · {t.descricao} · {destino?.nome} ·{" "}
                {destino?.endereco}
              </p>
            )}
            {t?.estado === "solicitada" && (
              <>
                <p>
                  Embale as peças com as etiquetas originais e entregue no ponto
                  da troca. Informe o código <strong>{t.codigo}</strong>.
                </p>
                <Formulario
                  acao="desistir"
                  campos={{ ponto: t.ponto, venda: v.id }}
                  rotulo="Cancelar troca"
                />
              </>
            )}
            {v.estado === "entregue" && !aberto && (
              <details>
                <summary>Solicitar troca</summary>
                <p>
                  Embale as peças e mantenha as etiquetas. Após solicitar, você
                  receberá o código para entregar no ponto.
                </p>
                {pontos.length ? (
                  <Formulario
                    acao="trocar"
                    campos={{ venda: v.id }}
                    rotulo="Solicitar troca"
                  >
                    <Seletor
                      pontos={pontos}
                      valor={
                        pontos.some((p) => p.id === v.ponto) ? v.ponto : ""
                      }
                    />
                    <label>
                      Peças, quantidades e tamanhos desejados
                      <input
                        required
                        name="descricao"
                        maxLength={150}
                        minLength={2}
                      />
                    </label>
                  </Formulario>
                ) : (
                  <a
                    href={getWhatsAppUrl(
                      "Preciso de ajuda para trocar o pedido " + v.id,
                    )}
                  >
                    Solicitar ajuda da central
                  </a>
                )}
              </details>
            )}
          </article>
        );
      })}
    </main>
  );
}
