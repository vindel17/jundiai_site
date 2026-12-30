"use client";

import { GUIA_TAMANHOS } from "@/data/catalogo";
import Link from "next/link";
import { getWhatsAppUrl } from "@/lib/constants";

export function SizeGuide() {
  const ajuda = getWhatsAppUrl("Quero ajuda para comparar as medidas de uma peça de uniforme.");
  return (
    <div className="uj-size-help">
      <div className="uj-photo">
        <span className="uj-photo-text">
          <strong>Em dúvida sobre o tamanho?</strong>
          Compare uma roupa que já serve com o{" "}
          <Link className="uj-link" href="/guia-de-tamanhos" target="_blank" rel="noopener">guia em centímetros</Link>.
          {ajuda !== "#" && (
            <> Para pedir ajuda, <a className="uj-link" href={ajuda} target="_blank" rel="noopener noreferrer">abra o WhatsApp</a>{" "}
              e anexe uma foto só da peça, sem a criança nem dados de identificação.</>
          )}
        </span>
      </div>

      <p className="uj-promise">
        <strong>Precisa trocar?</strong> Guarde a etiqueta na peça e consulte as opções em{" "}
        <Link href="/conta/pedidos" className="uj-link">Pedidos, retiradas e trocas</Link>.
      </p>

      <details className="uj-help">
        <summary>📏 Ver tabela por altura da criança</summary>
        <div className="uj-help-body">
          <table className="uj-help-table">
            <thead>
              <tr>
                <th>Tamanho</th>
                <th>Altura</th>
                <th>Idade</th>
              </tr>
            </thead>
            <tbody>
              {GUIA_TAMANHOS.map((linha) => (
                <tr key={linha.tamanho}>
                  <td>
                    <strong>{linha.tamanho}</strong>
                  </td>
                  <td>{linha.altura}</td>
                  <td>{linha.idade}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="uj-help-note">
            A altura é uma referência. Confira também as medidas de uma peça que já serve.
          </p>
        </div>
      </details>
    </div>
  );
}
