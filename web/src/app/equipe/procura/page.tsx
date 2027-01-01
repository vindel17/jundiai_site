import Link from "next/link";
import { getCatalogItem } from "@/data/catalogo";
import { canais, type Canal } from "@/lib/estoque/procura";
import { lerProcuraPeriodo } from "@/lib/estoque/registro";
import { acessoMetricas } from "../acesso";
import { NavAdmin, NegadoAdmin } from "../nav-admin";
import styles from "./procura.module.css";

export const metadata = { title: "Procura por tamanho" };
export const dynamic = "force-dynamic";
const rotulos: Record<Canal, string> = { site: "Site", whatsapp: "WhatsApp", pdv: "Loja parceira" };

export default async function Procura({ searchParams }: {
  searchParams: Promise<{ dias?: string; canal?: string }>;
}) {
  const acesso = await acessoMetricas("/equipe/procura");
  if (!acesso.ok) return <NegadoAdmin titulo="Procura por tamanho" aviso={acesso.aviso} />;
  const filtro = await searchParams;
  const dias = [1, 7, 30].find(d => String(d) === filtro.dias) ?? 7;
  const canal = canais.find(c => c === filtro.canal);
  const resultado = await lerProcuraPeriodo(dias, canal).catch(() => null);
  const linhas = resultado?.linhas.sort((a, b) => b.faltaram - a.faltaram || b.pecas - a.pecas || a.sku.localeCompare(b.sku));
  const somar = (campo: "pecas" | "faltaram" | "consultas" | "desconhecido") =>
    linhas?.reduce((s, l) => s + l[campo], 0);
  return <main id="conteudo" tabIndex={-1}>
    <span className="uj-kicker">Uniforme Jundiaí</span>
    <h1>Procura por tamanho</h1>
    <NavAdmin atual="/equipe/procura" />
    <div className={styles.painel}>
      <nav aria-label="Período e canal">
        <div>{[1, 7, 30].map(d => <Link key={d} aria-current={d === dias ? "page" : undefined}
          href={`?dias=${d}&canal=${canal ?? ""}`}>{d === 1 ? "Hoje" : d + " dias"}</Link>)}</div>
        <div>{[undefined, ...canais].map(c => <Link key={c ?? "todos"} aria-current={canal === c ? "page" : undefined}
          href={`?dias=${dias}&canal=${c ?? ""}`}>{c ? rotulos[c] : "Todos"}</Link>)}</div>
      </nav>
      {!linhas ? <p role="alert">Não foi possível ler a procura. Confira a configuração da coleta antes de interpretar os números.</p> :
      <>
        <div className={styles.totais}>
          <div>Consultas por tamanho<b>{somar("consultas")}</b></div>
          <div>Peças procuradas<b>{somar("pecas")}</b></div>
          <div>Peças que faltaram<b>{somar("faltaram")}</b></div>
          <div>Consultas sem contagem<b>{somar("desconhecido")}</b></div>
        </div>
        <p>Uma consulta por dia, peça, tamanho e identificação. Usamos a maior quantidade e a maior falta observadas.
          O total reúne canais quando há telefone verificado. Visitas anônimas podem se repetir em aparelhos diferentes.</p>
        {!linhas.length ? <p>Ainda não há consultas neste período e canal.</p> :
        <div className={styles.rolagem} role="region" aria-label="Quantidades por variação" tabIndex={0}>
          <table>
            <thead><tr>{["Peça", "Tam.", "Consultas", "Peças", "Faltaram", "Saldo zero", "Parcial", "Sem contagem"].map(t =>
              <th key={t}>{t}</th>)}</tr></thead>
            <tbody>{linhas.map(l => {
              const [id, tamanho] = l.sku.split(":");
              return <tr key={l.sku}>
                <th scope="row">{getCatalogItem(id)?.name ?? id}</th><td>{tamanho}</td>
                <td>{l.consultas}</td><td>{l.pecas}</td><td>{l.faltaram ? <strong>{l.faltaram}</strong> : 0}</td>
                <td>{l.zerado}</td><td>{l.parcial}</td><td>{l.desconhecido}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        <p>As três últimas colunas contam consultas. A loja considera só as peças livres no balcão.
          Site e WhatsApp consideram a disponibilidade geral. Antes da abertura ou se a leitura falhar, a consulta fica sem contagem.</p>
        <small>Horário de Brasília · {resultado?.fonte === "privado" ? "Coleta em armazenamento privado" : "Coleta integrada"} ·
          Uma consulta não confirma perda de venda. Use o relatório como sinal de interesse.</small>
      </>}
    </div>
  </main>;
}
