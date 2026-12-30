"use client";

import { useCallback, useState } from "react";
import { Camera } from "@/components/camera-qr";
import { lerLista } from "@/lib/lista-pecas";
import type { DraftMap } from "@/lib/pedido-rascunho";
import styles from "./lista.module.css";

export function LeitorLista({ usar }: { usar: (itens: DraftMap) => boolean | string }) {
  const [codigo, definirCodigo] = useState("");
  const [camera, abrirCamera] = useState(false);
  const [erro, definirErro] = useState("");

  const encerrar = useCallback((leitura?: string) => {
    abrirCamera(false);
    if (leitura === undefined) return;
    const valido = lerLista(leitura);
    definirCodigo(valido ? leitura : "");
    definirErro(valido ? "" : "Use apenas o código da lista de peças, que começa com UJ1.");
  }, []);

  return (
    <div className={styles.codigo}>
      {camera ? <Camera encerrar={encerrar} /> : (
        <>
          <button type="button" className="btn-secondary" onClick={() => abrirCamera(true)}>Ler QR da lista</button>
          <form onSubmit={e => {
            e.preventDefault();
            const itens = lerLista(codigo);
            if (!itens) {
              definirErro("Confira o código completo da lista. Ele começa com UJ1.");
              return;
            }
            const resultado = usar(itens);
            if (typeof resultado === "string") {
              definirErro(resultado);
            } else if (resultado) {
              definirCodigo("");
              definirErro("");
            }
          }}>
            <label>Ou digite o código
              <input value={codigo} autoComplete="off" autoCapitalize="characters" maxLength={64}
                spellCheck={false} placeholder="UJ1-…" aria-invalid={!!erro}
                onChange={e => { definirCodigo(e.target.value); definirErro(""); }} />
            </label>
            <button className="btn-primary" type="submit">Abrir lista</button>
          </form>
          {erro && <p className="uj-error" role="alert">{erro}</p>}
        </>
      )}
    </div>
  );
}
