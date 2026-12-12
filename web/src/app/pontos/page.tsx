import { usuarioOpcional } from "@/lib/pontos/dados";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { rede } from "@/lib/pontos/dados";
import { Grade } from "./grade";

export const metadata = { title: "Pontos parceiros em Jundiaí" };
export default async function Pontos({
  searchParams,
}: {
  searchParams: Promise<{ indisponivel?: string }>;
}) {
  const { pontos, saldos, erro } = await rede();
  return (
    <AppShell>
      <main className="pontos">
        <span className="uj-kicker">Jundiaí • Atendimento presencial</span>
        <h1>Pontos parceiros</h1>
        <p>
          Experimente os tamanhos, faça seu pedido com ajuda, retire ou entregue
          peças para troca. A previsão de chegada ao ponto é de 1 dia útil após
          o pagamento. Aguarde o aviso pelo WhatsApp.
        </p>
        <Link href="/conta/pedidos">Ver meus pedidos e solicitar troca</Link>
        {(await searchParams).indisponivel && (
          <p>O ponto indicado está indisponível. Escolha outro endereço.</p>
        )}
        {erro ? (
          <p>Não foi possível consultar os pontos agora.</p>
        ) : !pontos.length ? (
          <p>Ainda não há pontos ativos em Jundiaí.</p>
        ) : (
          pontos.map((p) => (
            <article key={p.id}>
              <small>{p.bairro}</small>
              <h2>{p.nome}</h2>
              <p>
                {p.endereco} · {p.horario}
              </p>
              <p>
                <b>Amostras para prova</b> · {p.amostras}
              </p>
              <a
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent(
                    p.endereco + ", " + p.bairro + ", Jundiaí SP",
                  )
                }
                target="_blank"
                rel="noreferrer"
              >
                Como chegar
              </a>
              <Link className="principal" href={"/comprar?local=" + p.id}>
                Pedir e retirar aqui
              </Link>
            </article>
          ))
        )}
        <section>
          <h2>Tem um comércio?</h2>
          <p>
            Receba R$ 4 por pacote entregue ou 5% da venda indicada pelo seu
            link e retirada no seu ponto.
          </p>
          <Link href="/seja-parceiro">
            Conhecer a parceria e cadastrar meu comércio
          </Link>
          <Link href="/parceiro">Acessar área do parceiro</Link>
        </section>
        {!erro && (
          <Grade
            saldos={saldos}
            avisos={(await usuarioOpcional()) ? "ativo" : "entrar"}
          />
        )}
      </main>
    </AppShell>
  );
}
