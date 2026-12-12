import Link from "next/link";
import { CATALOGO, TAMANHOS } from "@/data/catalogo";
import { Formulario } from "./controles";
import type { Saldos } from "@/lib/pontos/regras";

export function Grade({
  saldos,
  gestao = false,
  avisos,
}: {
  saldos: Saldos;
  gestao?: boolean;
  avisos?: "entrar" | "ativo";
}) {
  return (
    <section>
      <h2>Estoque central</h2>
      <p>
        {gestao
          ? "Informe o saldo disponível para venda. As amostras ficam fora deste saldo."
          : "Escolha uma peça para conferir os tamanhos disponíveis."}
      </p>
      {CATALOGO.map((item) => (
        <details key={item.id}>
          <summary>{item.name}</summary>
          {TAMANHOS.map((tamanho) => {
            const saldo = saldos[item.id + ":" + tamanho] ?? 0;
            const campos = { itemId: item.id, tamanho };
            return (
              <div className="linha" key={tamanho}>
                <b>Tam. {tamanho}</b>
                {gestao ? (
                  <Formulario
                    acao="estoque"
                    campos={{ ...campos, anterior: saldo }}
                    rotulo="Salvar"
                    key={saldo}
                  >
                    <input
                      aria-label={"Saldo tamanho " + tamanho}
                      name="quantidade"
                      type="number"
                      min="0"
                      required
                      defaultValue={saldo}
                    />
                  </Formulario>
                ) : saldo > 0 ? (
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
