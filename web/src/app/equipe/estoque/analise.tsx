"use client";

import { useState } from "react";
import { type Foco } from "@/lib/estoque/analise";
import { nomeSku, vincularCodigos } from "@/lib/estoque/planejamento";
import { analisar } from "./acoes";
import { instante } from "./formularios";
import s from "./estoque.module.css";

export function Codigos() {
  const [texto, mudar] = useState("");
  const v = vincularCodigos(texto);
  return <section className={s.bloco}>
    <h2>Códigos do Apontamento</h2>
    <p><a download href="/vinculo-pdv-jundiai.xlsx">Baixar tabela dos 60 vínculos</a></p>
    <p>Preencha a coluna F com o código exato da parceira. Copie as colunas E e F da linha 8 à 67 e cole abaixo.
      Cada linha associa um único código à peça e ao tamanho. Linhas sem código ficam de fora.</p>
    <label>Conferir vínculos<textarea value={texto} onChange={e => mudar(e.target.value)} maxLength={12000}
      placeholder="Cole as duas colunas da planilha aqui" rows={5} /></label>
    <p role="status">{v.quantidade} de 60 vínculos informados. A conferência é local e não ativa o PDV.</p>
    {v.erros.length > 0 && <div className={s.erro}>{v.erros.slice(0, 6).map(e => <p key={e}>{e}</p>)}</div>}
    {v.configuracao && <details>
      <summary>Configuração para o servidor do Apontamento</summary>
      <p>Confirme os códigos com o cadastro da unidade antes de aplicar. Só as variações vinculadas podem aparecer no caixa.</p>
      {Object.entries(v.configuracao).map(([k, valor]) => <label key={k}>{k}<textarea readOnly rows={3} value={valor}
        onFocus={e => e.currentTarget.select()} /></label>)}
    </details>}
  </section>;
}

export function Analise() {
  const [foco, selecionar] = useState<Foco>("prioridades");
  const [dados, definir] = useState<Awaited<ReturnType<typeof analisar>>>();
  const [ocupado, marcar] = useState(false);
  return <section className={s.bloco}>
    <h2>Prioridades do turno</h2>
    <p>A IA ordena até cinco recomendações com base nas quantidades calculadas. Nenhuma sugestão movimenta estoque ou envia mensagens.</p>
    <div className={s.barra}>
      <label>Assunto<select value={foco} disabled={ocupado} onChange={e => { selecionar(e.target.value as Foco); definir(undefined); }}>
        <option value="prioridades">O que precisa de atenção?</option>
        <option value="loja">O que enviar à parceira?</option>
        <option value="producao">O que antecipar ou produzir?</option>
        <option value="procura">Quais tamanhos faltaram?</option>
      </select></label>
      <button className={s.primario} disabled={ocupado} onClick={async () => {
        marcar(true);
        try { definir(await analisar(foco)); } catch { definir(null); } finally { marcar(false); }
      }}>{ocupado ? "Consultando…" : "Analisar agora"}</button>
    </div>
    <div aria-live="polite">
      {dados === null && <p>Não foi possível concluir. Atualize a página ou tente em um minuto.</p>}
      {dados && <>
        <p>{dados.ia ? "Ordem sugerida por IA" : "Ordem calculada pelo sistema"} em {instante(dados.agora)}.
          {dados.semSaldos && " Sem leitura do estoque."}{dados.semProcura && " Sem leitura da procura."}</p>
        {dados.itens.length ? <ol>{dados.itens.map(i =>
          <li key={i.sku + i.evidencia}><b>{nomeSku(i.sku)}</b> — {i.evidencia}</li>)}</ol> :
          <p>Nenhuma sugestão para o assunto com os dados disponíveis.</p>}
      </>}
    </div>
  </section>;
}
