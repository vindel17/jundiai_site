import type { Campanha } from "@/lib/voucher/campanha";
import Link from "next/link";
import { ContadorKits } from "@/components/contador-kits";
import { getWhatsAppUrl, MENSAGEM_SEPARAR, SITE } from "@/lib/constants";

export function HomeHub({ total, etapa }: { total: number; etapa: Campanha }) {
  const aberta = etapa.fase === "reservas";
  const whatsapp = getWhatsAppUrl(aberta ? MENSAGEM_SEPARAR : undefined);

  return (
    <main className="home-page">
      <section className="home-hero">
        <div className="home-hero-bg" aria-hidden />
        <div className="home-hero-inner">
          <span className="uj-kicker">{SITE.credenciamento}</span>
          <h1 className="home-title">
            Uniforme escolar <span>em Jundiaí</span>
          </h1>
          <p className="home-lead">{etapa.orientacao}</p>

          <div className="home-paths">
            <Link href={etapa.href} className="home-path home-path-primary">
              <strong>
                {etapa.acao}
                {aberta && <span className="home-tag">Sem pagar agora</span>}
                <span className="home-path-arrow" aria-hidden>
                  →
                </span>
              </strong>
              <span>
                {aberta ? "Escolha a escola e os tamanhos de cada aluno até 31 de dezembro."
                  : etapa.fase === "compras" ? "Guarde sua lista e mostre o código na loja para agilizar o atendimento."
                  : "Comece pelo kit sugerido ou escolha peça por peça."}
              </span>
            </Link>

            <Link href="/comprar#peca-avulsa" className="home-path">
              <strong>Só falta uma peça? <span className="home-path-arrow" aria-hidden>→</span></strong>
              <span>Vá direto ao modelo e ao tamanho que procura.</span>
            </Link>

            <Link href="/conta" className="home-path">
              <strong>Já fiz minha reserva <span className="home-path-arrow" aria-hidden>→</span></strong>
              <span>Entre com o mesmo número para consultar o uniforme de cada aluno.</span>
            </Link>
            {etapa.fase === "compras" && <Link href="/conta/pedidos" className="home-path">
              <strong>Acompanhar pedido <span className="home-path-arrow" aria-hidden>→</span></strong>
              <span>Consulte a entrega, a retirada ou uma troca.</span>
            </Link>}
            {aberta && whatsapp !== "#" ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="home-path">
                <strong>
                  Reservar pelo WhatsApp
                  <span className="home-path-arrow" aria-hidden>
                    →
                  </span>
                </strong>
                <span>Informe a escola e os tamanhos na conversa.</span>
              </a>
            ) : null}
          </div>
          <p className="home-lead">
            <strong>Prefere escolher na loja?</strong> Venha nos visitar, mesmo sem pedido e sem hora marcada.
            {" "}{SITE.enderecoLoja}.
          </p>
          <nav className="home-links" aria-label="Orientação para a compra">
            <Link href="/guia-de-tamanhos">Guia de tamanhos</Link>
            <Link href="/voucher-uniforme-jundiai">Como usar o voucher</Link>
          </nav>
          {aberta && <ContadorKits total={total} />}
        </div>
      </section>
    </main>
  );
}
