import Link from "next/link";
import { ContadorKits } from "@/components/contador-kits";
import { getWhatsAppUrl, MENSAGEM_SEPARAR, SITE } from "@/lib/constants";
import { COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

export function HomeHub({ total }: { total: number }) {
  const whatsapp = getWhatsAppUrl(MENSAGEM_SEPARAR);

  return (
    <main className="home-page">
      <section className="home-hero">
        <div className="home-hero-bg" aria-hidden />
        <div className="home-hero-inner">
          <span className="uj-kicker">{SITE.credenciamento}</span>
          <h1 className="home-title">
            Uniforme escolar <span>em Jundiaí</span>
          </h1>
          <p className="home-lead">
            As compras com o voucher da Prefeitura começam em {COMPRAS_VOUCHER_LABEL}.
            Reserve o kit da rede municipal, escolha a escola e os tamanhos, sem pagar agora.
          </p>
          <ContadorKits total={total} />

          <div className="home-paths">
            <Link href="/reserva" className="home-path home-path-primary">
              <strong>
                Reservar o kit
                <span className="home-tag">Sem pagar agora</span>
                <span className="home-path-arrow" aria-hidden>
                  →
                </span>
              </strong>
              <span>
                A gente separa o kit para {COMPRAS_VOUCHER_LABEL}. A reserva não
                obriga a compra.
              </span>
            </Link>

            {whatsapp !== "#" ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="home-path">
                <strong>
                  Fazer pelo WhatsApp
                  <span className="home-path-arrow" aria-hidden>
                    →
                  </span>
                </strong>
                <span>A mesma reserva, na conversa, com a escola e os tamanhos.</span>
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
