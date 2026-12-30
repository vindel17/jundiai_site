import Link from "next/link";
import { VALOR_KIT_FEMININO, VALOR_KIT_MASCULINO } from "@/lib/voucher/fatos";

export function PedidoHero({ direto }: { direto: boolean }) {
  return (
    <section className="uj-hero" aria-labelledby="uj-hero-title">
      <div className="uj-hero-bg" aria-hidden />
      <div className="uj-hero-inner">
        <span className="gift-badge">Rede municipal de Jundiaí · 2027</span>
        <h1 className="uj-hero-title" id="uj-hero-title">
          Monte seu <span>uniforme escolar</span>
        </h1>
        <p className="uj-hero-lead">
          {direto
            ? "Quer adiantar a retirada? Confira a opção de separação no resumo e pague com o voucher na loja."
            : "Monte sua lista por aqui ou venha escolher com a gente na loja."}
          {" "}Já reservou?{" "}
          <Link href="/conta" className="uj-link">Revisar meu kit</Link>
        </p>
        <div className="uj-credito">
          <strong>Crédito da Prefeitura por estudante</strong>
          <dl>
            <div><dt>Kit feminino</dt><dd>{VALOR_KIT_FEMININO}</dd></div>
            <div><dt>Kit masculino</dt><dd>{VALOR_KIT_MASCULINO}</dd></div>
          </dl>
          <Link href="/voucher-uniforme-jundiai">Como usar o voucher</Link>
        </div>
        <a href="#kit-rapido" className="btn-primary btn-gift uj-hero-cta">
          Começar pelo kit
        </a>
        <a href="#peca-avulsa" className="uj-avulsa-link uj-link">Escolher uma peça avulsa</a>
      </div>
    </section>
  );
}
