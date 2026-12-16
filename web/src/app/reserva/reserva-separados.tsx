import Link from "next/link";
import { ExcluirReserva } from "@/app/reserva/excluir-reserva";
import { textoPremioIndicacao } from "@/lib/indicacao/regras";
import { rotuloEntrega } from "@/lib/reserva/entrega";
import { kitCompleto, pecasDoKit, rotuloKit, rotuloTamanho } from "@/lib/reserva/kit";
import { familiaPodeExcluir, rotuloStatus } from "@/lib/reserva/status";
import type { listarReservasDoTelefone } from "@/lib/reserva/consultas";

type Linhas = Awaited<ReturnType<typeof listarReservasDoTelefone>>["linhas"];

/** Kits que a família já separou, no site ou pelo WhatsApp, e o link de indicação. */
export function KitsSeparados({ linhas, link }: { linhas: Linhas; link: string }) {
  if (linhas.length === 0) return null;

  return (
    <section className="reserva-bloco reserva-separados">
      <h2 className="reserva-titulo-bloco">Meu uniforme 2027</h2>
      <ul className="reserva-kits">
        {linhas.map((linha) => (
          <li key={linha.id} className="reserva-kit">
            <b>
              {linha.aluno} · {rotuloKit(linha.kit)}
            </b>
            <p className="reserva-kit-escola">{linha.escola}</p>
            <span className="kit-status">Reserva · {rotuloStatus(linha.status)}</span>
            <dl>
              {pecasDoKit(linha.kit).map((peca) => (
                <div key={peca.chave}>
                  <dt>{linha.tamanhos[peca.chave] && `${peca.quantidade} × `}{peca.nome}</dt>
                  <dd>{rotuloTamanho(linha.tamanhos[peca.chave])}</dd>
                </div>
              ))}
              {linha.entrega ? (
                <div>
                  <dt>Como receber</dt>
                  <dd>{rotuloEntrega(linha.entrega, kitCompleto(linha.tamanhos))}</dd>
                </div>
              ) : null}
            </dl>
            <Link className="btn-primary kit-revisar" href={`/conta/uniforme/${linha.id}`}
              aria-label={`Revisar kit de ${linha.aluno}`}>
              Revisar kit
            </Link>
            {familiaPodeExcluir(linha.status) ? (
              <ExcluirReserva id={linha.id} aluno={linha.aluno} />
            ) : null}
          </li>
        ))}
      </ul>
      {link ? (
        <p className="reserva-link">
          Indique outras famílias com o seu link. {textoPremioIndicacao()}
          <a href={link}>{link}</a>
        </p>
      ) : null}
    </section>
  );
}
