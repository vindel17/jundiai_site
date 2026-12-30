"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { codigoDaLista } from "@/lib/lista-pecas";
import type { PedidoLine } from "@/lib/pedido-state";
import styles from "./lista.module.css";

export function GuardarLista({ linhas, reserva = false }: { linhas: PedidoLine[]; reserva?: boolean }) {
  const codigo = codigoDaLista(linhas);
  const [aviso, avisar] = useState("");
  if (!codigo) return null;
  return (
    <details className={styles.guardar} onToggle={() => avisar("")}>
      <summary>Guardar minha lista de peças</summary>
      <div className={styles.codigo}>
        <p>Salve uma captura de tela ou copie o código. {reserva
          ? <>Para continuar, volte à mesma reserva em <b>Minha conta</b> e escolha <b>Reabrir lista nesta reserva</b>. A entrega deve ser conferida novamente.</>
          : <>Para reabrir, entre em <b>Uniformes</b> e escolha <b>Tenho um código de lista</b>.</>}</p>
        <strong>QR da lista de peças · sem valor de pagamento</strong>
        <div className={styles.qr}>
          <QRCodeSVG value={codigo} size={152} marginSize={4} title="Lista de peças, apenas para consulta" />
          <code>{codigo}</code>
        </div>
        <button type="button" className="btn-secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(codigo);
            avisar("Código copiado.");
          } catch {
            avisar("Selecione o código acima para copiar ou faça uma captura de tela.");
          }
        }}>Copiar código da lista</button>
        <p role="status">{aviso}</p>
        <p>O código guarda apenas peças, tamanhos e quantidades. Não reserva estoque. Confira os valores e a disponibilidade ao voltar.</p>
      </div>
    </details>
  );
}
