import { MINIMO_FRETE_GRATIS } from "@/lib/reserva/entrega";
import Image from "next/image";
import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { calcTotalCents, splitLines, type PedidoLine } from "@/lib/pedido-state";
import type { Saldos } from "@/lib/pontos/regras";

function ResumoLine({ line, saldo }: { line: PedidoLine; saldo?: number | null }) {
  const item = getCatalogItem(line.itemId);

  return (
    <li>
      {item ? (
        <span className="uj-resumo-thumb">
          <Image src={item.image} alt={item.name} width={180} height={135} />
        </span>
      ) : null}
      <span className="uj-resumo-item">
        {item?.name ?? line.itemId}
        <span>
          Tamanho {line.tamanho} · {line.qty}{" "}
          {line.qty === 1 ? "unidade" : "unidades"}
          {item && !line.aguardando && line.qty > 1 && ` · ${formatBRL(item.priceCents)} cada`}
        </span>
        {saldo === null && <span className="uj-resumo-falta">Em conferência</span>}
        {typeof saldo === "number" && saldo >= line.qty && <span>{saldo} disponíveis no total</span>}
        {typeof saldo === "number" && saldo < line.qty && (
          <span className="uj-resumo-falta">
            {saldo ? (saldo === 1 ? "Só 1 disponível" : `Só ${saldo} disponíveis`) : "Sem estoque"}
          </span>
        )}
      </span>
      <strong>{line.aguardando || !item ? "Fila de aviso" : formatBRL(item.priceCents * line.qty)}</strong>
    </li>
  );
}

export function ResumoPecas({ linhas, frete = 0, casa, saldos }: {
  linhas: PedidoLine[]; frete?: number; casa?: boolean; saldos?: Saldos;
}) {
  const { comprando, aguardando } = splitLines(linhas);
  const subtotal = calcTotalCents(comprando);
  const falta = saldos && comprando.some(l => (saldos[l.itemId + ":" + l.tamanho] ?? 0) < l.qty);
  return (
    <>
      <ul className="uj-resumo-list">
        {comprando.map((line) => (
          <ResumoLine key={`${line.itemId}-${line.tamanho}`} line={line}
            saldo={saldos ? (saldos[line.itemId + ":" + line.tamanho] ?? null) : undefined} />
        ))}
      </ul>

      {casa && subtotal > 0 && !frete && <p className="uj-help-note">Entrega grátis</p>}
      {frete > 0 && (
        <div className="uj-resumo-meta">
          <span>Peças · {formatBRL(subtotal)}</span>
          <span>Frete por Pix · {formatBRL(frete)}</span>
          <span>Faltam {formatBRL(MINIMO_FRETE_GRATIS - subtotal)} em peças para ter entrega grátis.</span>
        </div>
      )}
      <div className="uj-resumo-total">
        <span>{falta ? "Valor da lista" : "Total"}</span>
        <span>{formatBRL(subtotal + frete)}</span>
      </div>

      {aguardando.length > 0 ? (
        <>
          <p className="uj-waiting-title">
            Tamanhos em espera · consulte a equipe para solicitar um aviso
          </p>
          <ul className="uj-resumo-list">
            {aguardando.map((line) => (
              <ResumoLine
                key={`espera-${line.itemId}-${line.tamanho}`}
                line={line}
              />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
