"use client";

import { Retirada } from "@/app/pontos/retirada";
import type { Local, Saldos } from "@/lib/pontos/regras";
import { ResumoPecas } from "@/components/pedido/resumo-pecas";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { AlunoStep } from "@/components/pedido/pedido-steps";
import { usePedidoRascunho } from "@/components/pedido/use-pedido-rascunho";
import { WaIcon } from "@/components/site-topbar";
import { registrarCompra } from "@/app/conta/indicacao-acoes";
import { getWhatsAppUrl } from "@/lib/constants";
import { pedidoDoRascunho } from "@/lib/pedido-rascunho";
import {
  buildWhatsAppPedidoMessage,
  calcTotalCents,
  validatePedido,
} from "@/lib/pedido-state";
import { trackEvent } from "@/lib/utm";

export function PedidoResumo({
  direto,
  falhaEstoque,
  convite,
  pontos,
  saldos,
  logado,
  venda,
}: {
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

  const pedido = pedidoDoRascunho(rascunho);

  if (!hidratado) {
    return <div className="uj-empty">Carregando…</div>;
  }

  if (pedido.lines.length === 0) {
    return (
      <div className="uj-empty">
        <p>Não encontramos um pedido em andamento.</p>
        <Link href="/comprar" className="btn-primary">
          Montar meu pedido
        </Link>
      </div>
    );
  }

  const total = calcTotalCents(pedido.lines);
  const noPonto =
    pedido.delivery === "retirada" && (pontos.length > 0 || !!rascunho.ponto);
  const deliveryLabel = noPonto
    ? "Ponto parceiro"
    : pedido.delivery === "entrega"
      ? "Receber em casa"
      : "Combinar a retirada";

  const waHref = getWhatsAppUrl(buildWhatsAppPedidoMessage(pedido));
  const waConfigured = waHref !== "#";

  function handleConfirm(event: MouseEvent<HTMLAnchorElement>) {
    const validation = validatePedido(pedido);
    if (validation) {
      event.preventDefault();
      setError(validation);
      document
        .getElementById("fechamento")
        ?.scrollIntoView({ block: "center" });
      return;
    }

    setError(null);
    trackEvent("pedido_whatsapp");
    // Sem await e sem preventDefault: o link precisa abrir no mesmo gesto do
    // toque, senão o Safari trata como popup e bloqueia.
    void registrarCompra(total);
  }

  return (
    <div className="uj-resumo">
      <h1 className="uj-resumo-title">Confira seu pedido</h1>

      <div className="uj-card">
        <div className="uj-resumo-meta">
          <span>
            <strong>Entrega:</strong> {deliveryLabel}
          </span>
          {pedido.fotoNome ? (
            <span>
              <strong>Foto enviada:</strong> {pedido.fotoNome}
            </span>
          ) : null}
        </div>

        <ResumoPecas linhas={pedido.lines} />
      </div>

      <section className="uj-section" id="fechamento" style={{ padding: 0 }}>
        <div className="uj-step-head" style={{ marginTop: "1.5rem" }}>
          <h2>Para quem é o uniforme?</h2>
        </div>
        <p className="uj-step-hint" style={{ marginLeft: 0 }}>
          Precisamos do nome e da escola para a etiqueta e para o atendimento.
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

      {error ? (
        <p className="uj-error" role="alert" style={{ marginInline: 0 }}>
          {error}
        </p>
      ) : null}

      {falhaEstoque ? (
        <p role="alert">Não foi possível consultar o estoque. Atualize a página antes de confirmar.</p>
      ) : noPonto || direto ? (
        <Retirada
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
          {convite ? (
            <p className="uj-help-note" style={{ textAlign: "center" }}>
              Você chegou por um convite.{" "}
              <Link href="/entrar?proximo=/pedido/resumo" className="uj-link">
                Entre antes de confirmar
              </Link>{" "}
              para a família que te chamou somar no placar — e para ganhar as
              etiquetas.
            </p>
          ) : null}

          <p className="uj-help-note" style={{ textAlign: "center" }}>
            Ao confirmar, você fala com a gente no WhatsApp para combinar o
            pagamento e a entrega.
          </p>

          <div className="uj-resumo-actions">
            {waConfigured ? (
              <a
                className="btn-primary btn-gift"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleConfirm}
              >
                <WaIcon /> Confirmar no WhatsApp
              </a>
            ) : (
              <p className="uj-error" style={{ margin: 0 }}>
                Configure o número do WhatsApp para enviar o pedido.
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
