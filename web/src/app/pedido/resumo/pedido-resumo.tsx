"use client";

import type { Atalho } from "./atalhos";
import { Retirada } from "@/app/pontos/retirada";
import type { Local, Saldos } from "@/lib/pontos/regras";
import { ResumoPecas } from "@/components/pedido/resumo-pecas";
import { GuardarLista } from "@/components/pedido/guardar-lista";
import { ajusteDeEstoque } from "@/components/pedido/escolha";
import { formatBRL } from "@/data/catalogo";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { AlunoStep } from "@/components/pedido/pedido-steps";
import { usePedidoRascunho } from "@/components/pedido/use-pedido-rascunho";
import { WaIcon } from "@/components/site-topbar";
import { getWhatsAppUrl } from "@/lib/constants";
import { linhasDoRascunho, pedidoDoRascunho } from "@/lib/pedido-rascunho";
import {
  buildWhatsAppPedidoMessage,
  calcTotalCents,
  validateCarrinho,
} from "@/lib/pedido-state";
import { freteDaFamilia } from "@/lib/reserva/entrega";
import { trackEvent } from "@/lib/utm";
import { APLICATIVO_VOUCHER, COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

function Retomar({ atalhos, comLista }: { atalhos: Atalho[] | null; comLista: boolean }) {
  if (!atalhos) return <p className="uj-retomar">Não foi possível consultar suas reservas.
    {" "}<Link href="/conta" className="uj-link">Conferir minha conta</Link></p>;
  if (!atalhos.length) return null;
  return (
    <section className="uj-retomar" aria-label="Reservas da sua conta">
      <strong>Já fez uma reserva?</strong>
      <p>Escolha o aluno para continuar a reserva ou acompanhar o pedido que já existe.
        {comLista && " Se for uma compra à parte, continue abaixo."}</p>
      {atalhos.map(a => (
        <Link key={a.reserva} prefetch={false} href={a.pedido ? "/conta/pedidos#pedido-" + a.pedido
          : "/conta/uniforme/" + a.reserva + (comLista ? "?origem=lista" : "")}>
          <b>{a.aluno}</b><span>{a.pedido ? "Ver pedido" : "Revisar kit"} →</span>
        </Link>
      ))}
    </section>
  );
}

export function PedidoResumo({
  atalhos,
  antesDoVoucher,
  fila,
  direto,
  falhaEstoque,
  convite,
  pontos,
  saldos,
  logado,
  venda,
}: {
  atalhos: Atalho[] | null;
  antesDoVoucher: boolean;
  fila: boolean;
  direto: boolean;
  falhaEstoque: boolean;
  convite?: boolean;
  pontos: Local[];
  saldos: Saldos;
  logado: boolean;
  venda: string;
}) {
  const { rascunho, hidratado, alterar } = usePedidoRascunho();
  const [error, setError] = useState<string | null>(null);
  const noPonto = rascunho.delivery === "retirada" && pontos.length > 0;
  const confirmarNoSite = !antesDoVoucher && !falhaEstoque && (noPonto || direto);
  const pedido = pedidoDoRascunho(rascunho, confirmarNoSite);

  if (!hidratado) {
    return <div className="uj-empty">Carregando…</div>;
  }

  if (pedido.lines.length === 0) {
    return (
      <div className="uj-empty">
        <Retomar atalhos={atalhos} comLista={false} />
        <p>Não há peças na lista avulsa.</p>
        <Link href="/comprar" className="btn-primary">
          Montar meu pedido
        </Link>
      </div>
    );
  }

  const total = calcTotalCents(pedido.lines);
  const casa = pedido.delivery === "entrega";
  const frete = freteDaFamilia(total, casa);
  const ajuste = confirmarNoSite ? ajusteDeEstoque(rascunho.draft, saldos) : null;
  const novoTotal = ajuste?.mudancas.length && !ajuste.incerto && ajuste.quantidade
    ? calcTotalCents(linhasDoRascunho(ajuste.ajustado, true)) : 0;
  const novoFrete = novoTotal ? freteDaFamilia(novoTotal, casa) : 0;
  const deliveryLabel = noPonto
    ? "Ponto parceiro"
    : pedido.delivery === "entrega"
      ? "Receber em casa"
      : "Retirar na loja";

  const waHref = getWhatsAppUrl(buildWhatsAppPedidoMessage(pedido, frete));
  const waConfigured = waHref !== "#";

  function handleConfirm(event: MouseEvent<HTMLAnchorElement>) {
    const validation = validateCarrinho(pedido);
    if (validation) {
      event.preventDefault();
      setError(validation);
      return;
    }

    setError(null);
    // O toque abre o aplicativo. Só a confirmação de pagamento pode gerar
    // uma compra para o placar, mesmo que a família tenha vindo de um convite.
    trackEvent("pedido_whatsapp");
  }

  return (
    <div className="uj-resumo">
      <h1 className="uj-resumo-title" id="titulo-resumo" tabIndex={-1}>
        {confirmarNoSite ? "Confira seu pedido" : "Confira sua lista"}
      </h1>
      <Retomar atalhos={atalhos} comLista />
      <p className="uj-resumo-voucher">
        <strong>Vai usar o voucher?</strong> Pague pelo {APLICATIVO_VOUCHER} na loja credenciada{antesDoVoucher ? ` a partir de ${COMPRAS_VOUCHER_LABEL}` : ""}.
        {" "}Você também pode vir escolher com a gente, sem pedido e sem hora marcada.{" "}
        <Link href="/voucher-uniforme-jundiai" className="uj-link">Como funciona</Link>
      </p>

      <div className="uj-card">
        <div className="uj-resumo-meta">
          <span><strong>Recebimento</strong> · {deliveryLabel}{" "}
            <Link className="uj-link" href="/comprar#passo-2">Alterar</Link>
          </span>
        </div>

        <ResumoPecas linhas={pedido.lines} frete={frete} casa={casa} saldos={confirmarNoSite ? saldos : undefined} />
      </div>

      <GuardarLista linhas={pedido.lines} />

      {ajuste && novoTotal > 0 && (
        <section className="uj-retomar" aria-label="Ajuste opcional da lista">
          <strong>Quer levar as peças disponíveis?</strong>
          <p>Veja o que muda se você ajustar a lista ao estoque de agora.</p>
          <ul>{ajuste.mudancas.map(m => <li key={m}>{m}</li>)}</ul>
          <p>Novo total de <b>{formatBRL(novoTotal + novoFrete)}</b>
            {casa && (novoFrete ? `, com frete de ${formatBRL(novoFrete)} por Pix` : ", com entrega grátis")}.</p>
          <p>Para guardar a lista completa, copie o código acima antes de ajustar.</p>
          <button type="button" className="btn-secondary" onClick={() => {
            alterar({ draft: ajuste.ajustado });
            const titulo = document.getElementById("titulo-resumo");
            titulo?.focus({ preventScroll: true });
            titulo?.scrollIntoView({ block: "start" });
          }}>Ajustar a lista e revisar</button>
        </section>
      )}

      {confirmarNoSite && logado && !ajuste?.incerto && !ajuste?.mudancas.length && (
        <section className="uj-section" id="fechamento" style={{ padding: 0 }}>
          <div className="uj-step-head" style={{ marginTop: "1.5rem" }}>
            <h2>Para quem é o uniforme?</h2>
          </div>
          <p className="uj-step-hint" style={{ marginLeft: 0 }}>
            Informe o nome e a escola para confirmar o pedido. Para guardar a lista, use o código acima.
          </p>
          <AlunoStep
            alunoNome={rascunho.alunoNome}
            escola={rascunho.escola}
            onNome={(value) => {
              alterar({ alunoNome: value });
              setError(null);
            }}
            onEscola={(value) => {
              alterar({ escola: value });
              setError(null);
            }}
          />
        </section>
      )}

      {error ? (
        <p className="uj-error" role="alert" style={{ marginInline: 0 }}>
          {error}
        </p>
      ) : null}

      {confirmarNoSite ? (
        <Retirada
          fila={fila}
          canal={noPonto ? "ponto" : pedido.delivery === "entrega" ? "casa" : "loja"}
          pedido={pedido}
          pontos={pontos}
          saldos={saldos}
          local={rascunho.ponto}
          mudar={(ponto) => alterar({ ponto })}
          logado={logado}
          venda={venda}
        />
      ) : (
        <>
          {falhaEstoque && <p className="uj-error" role="alert">
            Não foi possível consultar o estoque. Guarde a lista e atualize a página antes de confirmar.
          </p>}
          {convite ? (
            <p className="uj-help-note" style={{ textAlign: "center" }}>
              Você chegou por um convite.{" "}
              <Link href="/entrar?proximo=/pedido/resumo" className="uj-link">
                Entre na sua conta
              </Link>{" "}
              para consultar suas reservas e pedidos.
            </p>
          ) : null}

          {waConfigured && <p className="uj-help-note" style={{ textAlign: "center" }}>
            {antesDoVoucher ? "Você já pode guardar a lista ou tirar dúvidas com a gente." :
              "Consulte a disponibilidade pelo WhatsApp."} A mensagem não inclui nome nem escola do aluno.
            Enviar a lista não reserva estoque nem gera cobrança.
          </p>}

          <div className="uj-resumo-actions">
            {waConfigured ? (
              <a
                className="btn-primary btn-gift"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleConfirm}
              >
                <WaIcon /> Continuar pelo WhatsApp
              </a>
            ) : (
              <p className="uj-error" style={{ margin: 0 }}>
                O WhatsApp está indisponível. Guarde a lista para consultar na loja.
              </p>
            )}
            <Link href="/comprar" className="btn-secondary">
              Voltar e alterar
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
