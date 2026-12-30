import Link from "next/link";
import { acessoEquipe } from "../acesso";
import { NavAdmin, NegadoAdmin } from "../nav-admin";
import { pode } from "@/lib/reserva/equipe";
import { ConferirLista } from "./conferir-lista";

export const metadata = { title: "Conferir lista de peças" };

export default async function ListasPage() {
  const acesso = await acessoEquipe("/equipe/listas");
  if (acesso.tipo !== "ok" || !pode(acesso.perfis, "ver")) {
    return <NegadoAdmin titulo="Conferir lista" aviso="O acesso a esta tela é exclusivo da equipe." />;
  }
  return (
    <main id="conteudo" tabIndex={-1}>
      <span className="uj-kicker">Balcão</span>
      <h1>Conferir lista de peças</h1>
      {pode(acesso.perfis, "metricas") ? <NavAdmin atual="/equipe/listas" /> : (
        <nav className="equipe-paginacao"><Link href="/equipe/reservas">Voltar às reservas</Link></nav>
      )}
      <ConferirLista />
    </main>
  );
}
