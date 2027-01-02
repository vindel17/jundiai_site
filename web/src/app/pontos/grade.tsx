import Link from "next/link";
import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { Formulario } from "./controles";
import type { Saldos } from "@/lib/pontos/regras";

export function Grade({
  saldos,
  gestao = false,
  reservados = {},
  avisos,
}: {
  saldos: Saldos;
  gestao?: boolean;
  reservados?: Saldos;
  avisos?: "entrar" | "ativo";
}) {
  return (
    <section>
      <h2>Estoque geral</h2>
      <p>
        {gestao
          ? "Informe o estoque físico por tamanho, incluindo as peças reservadas. Deixe de fora amostras e pedidos já pagos."
          : "Escolha uma peça para conferir os tamanhos disponíveis."}
      </p>
      {CATALOGO.map((item) => (
        <details key={item.id}>
          <summary>{item.name}</summary>
          {TAMANHOS.map((tamanho) => {
            const saldo = saldos[item.id + ":" + tamanho] ?? (gestao ? 0 : undefined);
            const reservado = reservados[item.id + ":" + tamanho] ?? 0;
            const fisico = (saldo ?? 0) + reservado;
            const campos = { itemId: item.id, tamanho };
            return (
              <div className="linha" key={tamanho}>
                <b>Tam. {tamanho}</b>
                {gestao && <span>{saldo} {saldo === 1 ? "livre" : "livres"} · {reservado} {reservado === 1 ? "reservada" : "reservadas"}</span>}
                {gestao ? (
                  <Formulario
                    acao="estoque"
                    campos={{ ...campos, anterior: fisico }}
                    rotulo="Salvar"
                    key={fisico}
                  >
                    <input
                      aria-label={"Estoque físico de " + item.name + " tamanho " + tamanho}
                      name="quantidade"
                      type="number"
                      min={reservado}
                      required
                      defaultValue={fisico}
                    />
                  </Formulario>
                ) : saldo === undefined ? <span>Em conferência</span> : saldo > 0 ? (
                  <span>{saldo} em estoque</span>
                ) : avisos === "ativo" ? (
                  <Formulario
                    acao="aviso"
                    campos={campos}
                    rotulo="Avise-me quando chegar"
                    sucesso="Aviso no WhatsApp ativado."
                  />
                ) : avisos === "entrar" ? (
                  <Link href="/entrar?proximo=/pontos">
                    Avise-me quando chegar
                  </Link>
                ) : (
                  <span>Sem estoque</span>
                )}
              </div>
            );
          })}
        </details>
      ))}
    </section>
  );
}
