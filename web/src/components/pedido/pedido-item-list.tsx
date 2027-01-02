"use client";

import Image from "next/image";
import {
  CATALOGO,
  TAMANHOS,
  describeDisponibilidade,
  formatBRL,
  getDisponibilidade,
  type Tamanho,
} from "@/data/catalogo";
import { QTD_MAX, type DraftMap } from "@/lib/pedido-rascunho";
import { eTamanhoKit } from "@/lib/reserva/kit";
import { rotuloMedida } from "@/lib/reserva/medidas";
import { COMPRAS_VOUCHER_LABEL } from "@/lib/voucher/fatos";

type Props = {
  aberta: boolean;
  saldos?: Record<string, number>;
  draft: DraftMap;
  showSizeWarning: boolean;
  onToggle: (id: string) => void;
  onQty: (id: string, delta: number) => void;
  onTamanho: (id: string, tamanho: Tamanho) => void;
};

function descricaoDoSaldo(saldo: number, qtd: number) {
  if (saldo <= 0) return "Sem estoque. Peça um aviso no resumo.";
  if (saldo < qtd) return `Há ${saldo} em estoque. Você escolheu ${qtd}. Revise a quantidade.`;
  return saldo === 1 ? "1 disponível no total" : `${saldo} disponíveis no total`;
}

export function PedidoItemList({
  aberta,
  saldos,
  draft,
  showSizeWarning,
  onToggle,
  onQty,
  onTamanho,
}: Props) {
  return (
    <ul className="uj-products">
      {CATALOGO.map((item) => {
        const row = draft[item.id];
        const detailId = `detalhe-${item.id}`;
        const isPhoto =
          item.image.endsWith(".jpg") || item.image.endsWith(".png");
        const saldo =
          saldos && row.tamanho
            ? saldos[item.id + ":" + row.tamanho]
            : undefined;
        const disponibilidade = row.tamanho
          ? getDisponibilidade(item.id, row.tamanho)
          : null;
        const aguardando = !saldos && disponibilidade?.status === "espera";
        const medida = eTamanhoKit(row.tamanho) ? rotuloMedida(item.id, row.tamanho) : "";
        const status = saldo === undefined ? disponibilidade?.status :
          saldo < row.qty ? "encomenda" : "pronta";

        return (
          <li
            key={item.id}
            id={`item-${item.id}`}
            tabIndex={-1}
            className={`uj-product${row.selected ? " selected" : ""}`}
          >
            <div className="uj-product-main">
              <div className="uj-product-img">
                <Image
                  src={item.image}
                  alt={`${item.name} — frente, costas e vista`}
                  width={isPhoto ? 800 : 144}
                  height={isPhoto ? 600 : 144}
                  sizes="(max-width: 512px) 100vw, 512px"
                />
              </div>
              <div className="uj-product-body">
                <div className="uj-product-info">
                  <h3 className="uj-product-name">{item.name}</h3>
                  <p className="uj-product-hint">{item.hint}</p>
                </div>
                <button
                  type="button"
                  className={`uj-add-btn${row.selected ? " is-added" : ""}`}
                  aria-expanded={row.selected}
                  aria-controls={detailId}
                  onClick={() => onToggle(item.id)}
                >
                  {row.selected ? "Remover" : "Escolher"}
                </button>
              </div>
            </div>

            {row.selected ? (
              <div className="uj-product-detail" id={detailId} tabIndex={-1}>
                <p className="uj-detail-label">{item.name} · {formatBRL(item.priceCents)} por peça</p>
                <p className="uj-detail-label">{saldos ? "Tamanho e estoque total disponível" : "Qual o tamanho?"}</p>
                <div
                  className={saldos ? "uj-sizes uj-sizes-stock" : "uj-sizes"}
                  role="group"
                  aria-label={`Tamanho de ${item.name}`}
                >
                  {TAMANHOS.map((t) => {
                    const disponiveis = saldos ? saldos[item.id + ":" + t] : undefined;
                    const classe = disponiveis === undefined ? getDisponibilidade(item.id, t).status :
                      disponiveis ? "com-saldo" : "sem-saldo";
                    return (
                      <button
                        key={t}
                        type="button"
                        className={`uj-size uj-size-${classe}${
                          row.tamanho === t ? " active" : ""
                        }`}
                        aria-pressed={row.tamanho === t}
                        onClick={() => onTamanho(item.id, t)}
                      >
                        {t}
                        {saldos && disponiveis === undefined && <small>A conferir</small>}
                        {disponiveis !== undefined && (
                          <small>{disponiveis ? `${disponiveis} un.` : "Em falta"}</small>
                        )}
                      </button>
                    );
                  })}
                </div>

                {showSizeWarning && !row.tamanho ? (
                  <p className="uj-size-missing">Falta escolher o tamanho</p>
                ) : null}

                {disponibilidade ? (
                  <p
                    role="status"
                    className={`uj-availability uj-availability-${status}`}
                  >
                    {!aberta ? `Lista para consulta. Compras com voucher a partir de ${COMPRAS_VOUCHER_LABEL}.`
                      : saldo === undefined
                      ? saldos ? "Vamos conferir este tamanho antes de confirmar." : describeDisponibilidade(disponibilidade)
                      : descricaoDoSaldo(saldo, row.qty)}
                  </p>
                ) : null}

                {row.tamanho && <p className="uj-product-hint">
                  {medida || "Medidas em conferência. Podemos ajudar você na loja ou pelo WhatsApp."}
                </p>}

                <div className="uj-qty-row">
                  <div className="uj-qty">
                    <button
                      type="button"
                      aria-label={`Diminuir quantidade de ${item.name}`}
                      disabled={row.qty <= 1}
                      onClick={() => onQty(item.id, -1)}
                    >
                      −
                    </button>
                    <span className="uj-qty-value" aria-live="polite">
                      {row.qty}
                    </span>
                    <button
                      type="button"
                      aria-label={`Aumentar quantidade de ${item.name}`}
                      disabled={row.qty >= QTD_MAX}
                      onClick={() => onQty(item.id, 1)}
                    >
                      +
                    </button>
                  </div>
                  {aguardando && <span className="uj-line-total">Fila de aviso</span>}
                </div>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
