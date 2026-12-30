"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { LeitorLista } from "./leitor-lista";
import { TAMANHOS, type Tamanho } from "@/data/catalogo";
import { kitSugerido } from "@/lib/lista-pecas";
import type { DraftMap } from "@/lib/pedido-rascunho";
import styles from "./lista.module.css";

type Props = {
  usar: (draft: DraftMap, origem: "kit" | "codigo") => boolean;
};

export function InicioRapido({ usar }: Props) {
  const [tamanho, definirTamanho] = useState<Tamanho | "">("");
  const [aberto, abrir] = useState(false);
  const [aviso, avisar] = useState("");

  return (
    <section className={styles.inicio} aria-labelledby="kit-rapido">
      <h2 id="kit-rapido" tabIndex={-1}>Começar com as 6 peças sugeridas</h2>
      <p>Escolha uma opção e ajuste o que quiser. Se preferir, <a href="#passo-1">escolha peça por peça</a>.</p>
      <label>
        Tamanho inicial
        <select value={tamanho} onChange={e => definirTamanho(e.target.value as Tamanho | "")}>
          <option value="">Escolher em cada peça</option>
          {TAMANHOS.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <div className={styles.kits}>
        {(["masculino", "feminino"] as const).map(kit => (
          <button key={kit} type="button" onClick={() => {
            if (usar(kitSugerido(kit, tamanho), "kit")) {
              avisar(tamanho ? "Kit adicionado. Confira o tamanho de cada peça." : "Kit adicionado. Escolha os tamanhos abaixo.");
            }
          }}>
            <Image src={`/produtos/kit-${kit}.jpg`} alt="" width={250} height={187} sizes="(max-width: 512px) 40vw, 210px" />
            {kit === "masculino" ? "Com bermuda" : "Com short-saia"}
          </button>
        ))}
      </div>
      <Link href="/guia-de-tamanhos" target="_blank" rel="noopener">Consultar medidas das peças</Link>
      <details onToggle={e => abrir(e.currentTarget.open)}>
        <summary>Tenho um código de lista</summary>
        <p>Use o código gerado no resumo. Para uma reserva, <Link href="/conta">entre na sua conta</Link>.</p>
        {aberto && <LeitorLista usar={itens => {
          if (!usar(itens, "codigo")) return false;
          avisar("Lista aberta. Confira os tamanhos, quantidades e a forma de recebimento.");
          return true;
        }} />}
      </details>
      <p className="sr-only" role="status">{aviso}</p>
    </section>
  );
}
