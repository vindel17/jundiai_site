import Link from "next/link";
import { acessoEquipe } from "../acesso";
import { NavAdmin, NegadoAdmin } from "../nav-admin";
import { modoBalcao } from "@/lib/estoque/balcao";
import { avisosDeFilaAtivos } from "@/lib/estoque/avisos";
import { carregarGestao } from "./dados";
import { PainelEstoque } from "./painel";
import s from "./estoque.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gestão de estoque" };

export default async function Estoque() {
  const acesso = await acessoEquipe("/equipe/estoque");
  if (acesso.tipo !== "ok" || !acesso.perfis.includes("admin")) {
    return <NegadoAdmin titulo="Gestão de estoque" aviso="Esta tela é só da administração." />;
  }
  const { gestao, instalar, procura } = await carregarGestao();
  return <main id="conteudo" tabIndex={-1}>
    <span className="uj-kicker">Uniforme Jundiaí</span>
    <h1>Gestão de estoque</h1>
    <NavAdmin atual="/equipe/estoque" />
    <div className={s.painel}>
      {!gestao && <section className={s.aviso} role="status">
        <b>{instalar ? "Aguardando a instalação do estoque por local." : "Não foi possível ler os saldos agora."}</b>
        <p>A conferência dos códigos e o <Link href="/equipe/procura">relatório de procura</Link> ficam disponíveis separadamente.
          As quantidades só aparecem depois da contagem.</p>
      </section>}
      <PainelEstoque g={gestao} procura={procura} avisos={avisosDeFilaAtivos()}
        modo={modoBalcao()} />
    </div>
  </main>;
}
