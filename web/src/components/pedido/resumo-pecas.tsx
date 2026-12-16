import Image from "next/image";
import { formatBRL, getCatalogItem } from "@/data/catalogo";
import { calcTotalCents, splitLines, type PedidoLine } from "@/lib/pedido-state";

function ResumoLine({ line }: { line: PedidoLine }) {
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
      </span>
      <strong>{line.aguardando || !item ? "Fila de aviso" : formatBRL(item.priceCents * line.qty)}</strong>
    </li>
  );
}

export function ResumoPecas({ linhas, frete = 0 }: { linhas: PedidoLine[]; frete?: number }) {
  const { comprando, aguardando } = splitLines(linhas);
  return (
    <>
      <ul className="uj-resumo-list">
        {comprando.map((line) => (
          <ResumoLine key={`${line.itemId}-${line.tamanho}`} line={line} />
        ))}
      </ul>

      {frete > 0 && (
        <div className="uj-resumo-meta">
          <span>Peças · {formatBRL(calcTotalCents(comprando))}</span>
          <span>Frete · {formatBRL(frete)}</span>
        </div>
      )}
      <div className="uj-resumo-total">
        <span>Total</span>
        <span>{formatBRL(calcTotalCents(comprando) + frete)}</span>
      </div>

      {aguardando.length > 0 ? (
        <>
          <p className="uj-waiting-title">
            Avisamos você quando estes tamanhos chegarem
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
