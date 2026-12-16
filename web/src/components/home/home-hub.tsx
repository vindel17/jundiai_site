import { reservaAberta } from "@/lib/reserva/kit";
import { comprasAbertas } from "@/lib/reserva/pedido";
import Link from "next/link";
import { ContadorKits } from "@/components/contador-kits";
import { getWhatsAppUrl, MENSAGEM_SEPARAR, SITE } from "@/lib/constants";
import { COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

export function HomeHub({ total }: { total: number }) {
  const aberta = reservaAberta();
  const vendas = comprasAbertas();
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
          <p className="home-lead">
            {vendas ? "Confira seu kit ou monte um novo pedido de uniforme para 2027." :
              `As compras com o voucher da Prefeitura começam em ${COMPRAS_VOUCHER_LABEL}. ` +
              (aberta ? "Reserve o kit da rede municipal, escolha a escola e os tamanhos, sem pagar agora."
                : "As reservas terminaram. Você já pode conferir o kit na sua conta.")}
          </p>
          {aberta && <ContadorKits total={total} />}

          <div className="home-paths">
            <Link href={aberta ? "/reserva" : "/conta"} className="home-path home-path-primary">
              <strong>
                {aberta ? "Reservar o kit" : "Meu uniforme 2027"}
                {aberta && <span className="home-tag">Sem pagar agora</span>}
                <span className="home-path-arrow" aria-hidden>
                  →
                </span>
              </strong>
              <span>
                {aberta ? `A gente separa o kit para ${COMPRAS_VOUCHER_LABEL}. A reserva não obriga a compra.`
                  : "Revise as peças e os tamanhos de cada aluno."}
              </span>
            </Link>

            {vendas && <Link href="/comprar" className="home-path">
              <strong>Montar um pedido →</strong>
              <span>Escolha as peças mesmo sem reserva.</span>
            </Link>}
            {whatsapp !== "#" ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="home-path">
                <strong>
                  {aberta ? "Fazer pelo WhatsApp" : "Falar com a equipe"}
                  <span className="home-path-arrow" aria-hidden>
                    →
                  </span>
                </strong>
                <span>{aberta ? "A mesma reserva, na conversa, com a escola e os tamanhos." : "Tire suas dúvidas pelo WhatsApp."}</span>
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
