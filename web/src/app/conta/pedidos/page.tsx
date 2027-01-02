import Link from "next/link";
import { Esperas, dataLoja } from "./esperas";
import { AcaoFila } from "@/app/pontos/fila";
import { AtualizarPedidos } from "./atualizar";
import { Andamento } from "./andamento";
import { operacaoDisponivel } from "@/lib/pontos/liberacao";
import { situacaoDoPedido } from "./situacao";
import { Prazo } from "@/app/pontos/prazo";
import { Formulario, QR } from "@/app/pontos/controles";
import { Seletor } from "@/app/pontos/retirada";
import { rede, usuario } from "@/lib/pontos/dados";
import {
  adminConfigurado,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { formatBRL } from "@/data/catalogo";
import { descreverEndereco } from "@/lib/pontos/endereco";
import { getWhatsAppUrl } from "@/lib/constants";
import type { Linha } from "@/lib/pontos/regras";

export default async function Pedidos() {
  const user = await usuario("/conta/pedidos");
  const { pontos, erro, agora } = await rede();
  if (!adminConfigurado() || erro)
    return <p>Consulta de pedidos indisponível no momento.</p>;
  const db = createSupabaseAdminClient();
  const { data: vendas } = await db
    .from("venda_ponto")
    .select("*")
    .eq("familia", user.id)
    .order("criado", { ascending: false })
    .throwOnError();
  const marcadas = operacaoDisponivel() ? [...new Set(vendas.map(v => v.janela).filter(Boolean))] : [];
  const janelas = marcadas.length ? (await db.from("janela_operacao").select("id,inicio,fim")
    .in("id", marcadas).throwOnError()).data : [];
  const config = marcadas.length ? (await db.from("config_estoque").select("agenda_ativa").single()).data : null;
  const { data: trocas } = await db
    .from("troca_ponto")
    .select("*")
    .eq("familia", user.id)
    .order("criado", { ascending: false })
    .throwOnError();
  const ids = [
    ...new Set([...vendas.map((v) => v.ponto), ...trocas.map((t) => t.ponto)].filter(Boolean)),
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
      <Link href="/conta">← Minha conta</Link>
      <h1>Pedidos, retiradas e trocas</h1>
      {operacaoDisponivel() && <Esperas familia={user.id} />}
      {!!vendas.length && <AtualizarPedidos acompanhar={vendas.some(v => ["pagamento","rota","disponivel"].includes(v.estado))}
        noCaixa={vendas.some(v => v.pagar_na_retirada && v.estado === "pagamento" && !!v.conferencia_em)} />}
      {!vendas.length && (
        <p>Você ainda não tem pedidos.</p>
      )}
      {vendas.map((v) => {
        const p = locais.find((p) => p.id === v.ponto);
        const t = trocas.find((t) => t.venda === v.id);
        const destino = locais.find((p) => p.id === t?.ponto);
        const aberto = t && ["solicitada", "recebida"].includes(t.estado);
        const local = p?.nome ?? (v.canal === "casa" ? "Entrega em casa" : "Retirada na loja");
        const wa = getWhatsAppUrl(
          "Quero combinar o pagamento do pedido #" + v.id + " · " + local +
          ". Peças " + formatBRL(v.total - v.frete) +
          (v.frete ? ". Preciso do Pix Copia e Cola para o frete de " + formatBRL(v.frete) + "." : ""),
        );
        const pagar = (
          <>
            {v.etapa === "aguarda" && <details>
              <summary>Mostrar QR de atendimento no caixa</summary>
              <QR valor={"UJ-PEDIDO-" + v.id} />
              <p>Esse QR apenas localiza o pedido. Para pagar com o voucher, use o aplicativo oficial na loja credenciada.</p>
            </details>}
            <p>Se já pagou, informe a equipe imediatamente e não pague novamente.</p>
            {wa !== "#" ? (
              <a className="principal" href={wa}>Falar com a equipe sobre o pagamento</a>
            ) : <p>Contato pelo WhatsApp indisponível no momento.</p>}
            <Formulario acao="cancelar" rotulo="Cancelar pedido"
              campos={{ venda: v.id, ...(v.ponto ? { ponto: v.ponto } : {}) }}
              confirmar="Cancelar o pedido e liberar as peças?" />
          </>
        );
        return (
          <article key={v.id} id={`pedido-${v.id}`}>
            <small>#{v.id.slice(0, 8)} · {situacaoDoPedido(v)}</small>
            <h2>{v.aluno} · {local}</h2>
            {v.prazo_ativo && v.estado === "pagamento" && v.etapa === "pronto" && !v.conferencia_em && !v.cancelamento_em && <>
              {v.guardar_ate ? <p>Guardamos até <strong>{dataLoja(v.guardar_ate)}</strong>, horário de Brasília.</p>
                : <p>Confira o prazo de guarda com a equipe. O aviso ainda não tem prazo confirmado.</p>}
              {v.guardar_ate && !v.prorrogado && <AcaoFila campos={{ acao: "prorrogar", venda: v.id }}
                rotulo="Pedir mais um dia de atendimento" sucesso="Prazo ampliado." />}
            </>}
            {v.cancelamento_em && <p>Recebemos seu pedido de cancelamento. A equipe vai devolver as peças ao estoque. Não é preciso ir à loja.</p>}
            {v.etapa && !v.cancelamento_em && v.estado !== "cancelado" && (
              <Andamento pedido={v} janela={janelas.find(j => j.id === v.janela)}
                agenda={!!config?.agenda_ativa} agora={agora} />
            )}
            {p && <p>{p.endereco} · {p.bairro} · {p.horario}</p>}
            {v.endereco_entrega && <p>{descreverEndereco(v.endereco_entrega)}</p>}
            {v.itens.map((l: Linha) => (
              <p key={l.sku}>
                {l.qty} × {l.nome} · Tam. {l.tamanho}
              </p>
            ))}
            {v.canal === "casa" && (v.frete > 0 ? (
              <p>Peças · {formatBRL(v.total - v.frete)} · Frete por Pix · {formatBRL(v.frete)}</p>
            ) : <p>Entrega grátis</p>)}
            <strong>Total do pedido · {formatBRL(v.total)}</strong>
            {v.estado === "pagamento" && v.frete > 0 && (
              <p>A equipe envia o Pix do frete pelo WhatsApp. Confira o recebedor e o valor antes de pagar.</p>
            )}
            {v.expirou_em && (
              <>
                <p>O prazo de 30 minutos terminou e as peças foram liberadas. Se já pagou, fale com a equipe antes de refazer o pedido.</p>
                {wa !== "#" && <a href={getWhatsAppUrl("Preciso conferir o pagamento do pedido #" + v.id)}>Conferir com a equipe</a>}
                <Link href={v.reserva_id ? "/conta/uniforme/" + v.reserva_id : "/comprar"}>Consultar disponibilidade</Link>
              </>
            )}
            {v.estado === "cancelado" && !v.expirou_em && v.reserva_id && (
              <Link href={"/conta/uniforme/" + v.reserva_id}>Voltar ao kit reservado</Link>
            )}
            {v.pagar_na_retirada && v.estado === "pagamento" && !v.conferencia_em && !v.cancelamento_em && (
              <details>
                <summary>Preciso cancelar</summary>
                <Formulario acao="cancelar" rotulo="Cancelar pedido" campos={{ venda: v.id, origem: "familia" }}
                  sucesso="Solicitação registrada." confirmar="Cancelar este pedido e devolver as peças ao estoque?" />
              </details>
            )}
            {!v.pagar_na_retirada && v.estado === "pagamento" && (v.conferencia_em ? (
              <p>A equipe está conferindo o pagamento. As peças continuam reservadas.</p>
            ) : v.expira_em ? (
              <Prazo fim={v.expira_em} servidor={agora}>{pagar}</Prazo>
            ) : pagar)}
            {!v.etapa && v.estado === "rota" && !p && <p>Pagamento confirmado. Combine a entrega ou retirada com a equipe.</p>}
            {!v.etapa && v.estado === "rota" && p && (
              <p>
                Previsão de 1 dia útil após o pagamento. Aguarde o WhatsApp
                antes de ir ao ponto.
              </p>
            )}
            {!v.etapa && v.estado === "disponivel" && (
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
            {v.estado === "entregue" && !p && wa !== "#" && (
              <a href={getWhatsAppUrl((v.canal === "casa" ? "Quero combinar uma troca em casa para o pedido #" :
                "Preciso de ajuda com a troca do pedido #") + v.id)}>
                {v.canal === "casa" ? "Combinar troca em casa com a equipe" : "Solicitar troca com a central"}
              </a>
            )}
            {v.estado === "entregue" && p && !aberto && (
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
