"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Seletor } from "@/app/pontos/retirada";
import type { Local } from "@/lib/pontos/regras";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { CATALOGO, type Tamanho } from "@/data/catalogo";
import { SITE } from "@/lib/constants";
import { linhasDoRascunho, pedidoDoRascunho, QTD_MAX, rascunhoAtual, type DraftMap, type Rascunho } from "@/lib/pedido-rascunho";
import {
  splitLines,
  validateCarrinho,
} from "@/lib/pedido-state";
import { procurar } from "@/lib/estoque/cliente";
import { trackEvent } from "@/lib/utm";
import { useHelpWhatsApp } from "@/components/site-topbar";
import { PedidoHero } from "./pedido-hero";
import { InicioRapido } from "./inicio-rapido";
import { PedidoItemList } from "./pedido-item-list";
import { EntregaStep, IncludedBanner } from "./pedido-steps";
import { SizeGuide } from "./size-guide";
import { usePedidoRascunho } from "./use-pedido-rascunho";

type NextAction =
  | { kind: "guide"; label: string; target: string; message: string | null }
  | { kind: "finish"; label: string };

type Props = {
  aberta: boolean;
  falhaEstoque: boolean;
  consultado: string;
  direto: boolean;
  saldos: Record<string, number>;
  pontos: Local[];
  local?: string;
  selecao?: Rascunho;
  linkInvalido: boolean;
  provaSocial?: ReactNode;
};

function mostrarPeca(id: string) {
  requestAnimationFrame(() => {
    const alvo = document.getElementById("detalhe-" + id);
    alvo?.focus({ preventScroll: true });
    alvo?.scrollIntoView({ block: "start" });
  });
}

export function PedidoFunnel({
  provaSocial,
  aberta,
  falhaEstoque,
  consultado,
  direto,
  pontos,
  local,
  saldos,
  selecao,
  linkInvalido,
}: Props) {
  const router = useRouter();
  const help = useHelpWhatsApp();
  const { rascunho, alterar, alterarDraft } = usePedidoRascunho();
  const [error, setError] = useState<string | null>(null);
  const [showSizeWarning, setShowSizeWarning] = useState(false);
  const [consultando, atualizar] = useTransition();

  useEffect(() => {
    if (!selecao) {
      if (local && !linkInvalido) alterar({ delivery: "retirada", ponto: local });
      return;
    }
    // Consumir o link só uma vez. Atualizar a aba ou voltar do resumo preserva as edições.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("itens") && !url.searchParams.has("peca")) return;
    for (const chave of ["itens", "peca", "receber"]) url.searchParams.delete(chave);
    window.history.replaceState(null, "", url.pathname + url.search);
    const salvo = rascunhoAtual();
    if ((salvo.alunoNome || salvo.escola || Object.values(salvo.draft).some(l => l.selected)) &&
        !window.confirm("Abrir a lista do link no lugar deste rascunho? Os dados do aluno serão limpos. Suas reservas continuam iguais.")) return;
    procurar(linhasDoRascunho(selecao.draft));
    alterar(selecao);
    const itens = Object.keys(selecao.draft).filter(id => selecao.draft[id].selected);
    if (itens.length === 1) mostrarPeca(itens[0]);
    else document.getElementById("passo-1")?.scrollIntoView({ block: "start" });
  }, [local, alterar, selecao, linkInvalido]);
  const { draft, delivery } = rascunho;
  const estoqueCentral = direto || (delivery === "retirada" && pontos.length > 0);
  const lines = useMemo(() => linhasDoRascunho(draft, estoqueCentral), [draft, estoqueCentral]);

  const selectedCount = Object.values(draft).filter(
    (row) => row.selected,
  ).length;
  const { comprando, aguardando } = splitLines(lines);
  const totalPieces = comprando.reduce((sum, line) => sum + line.qty, 0);

  const nextAction: NextAction = useMemo(() => {
    if (selectedCount === 0) {
      return {
        kind: "guide",
        label: "Escolher kit ou peças",
        target: "kit-rapido",
        message: null,
      };
    }
    const semTamanho = CATALOGO.find(
      (item) => draft[item.id].selected && !draft[item.id].tamanho,
    );
    if (semTamanho) {
      return {
        kind: "guide",
        label: "Escolher tamanho",
        target: `item-${semTamanho.id}`,
        message: `Falta o tamanho da peça “${semTamanho.name}”.`,
      };
    }
    return { kind: "finish", label: "Ver meu pedido" };
  }, [selectedCount, draft]);

  const progress = [selectedCount > 0, nextAction.kind === "finish"];

  function clearError() {
    setError(null);
  }

  function usarLista(nova: DraftMap, origem: "kit" | "codigo") {
    const importar = origem === "codigo";
    const identificacao = rascunho.alunoNome || rascunho.escola;
    if (selectedCount || (importar && identificacao)) {
      const mensagem = importar
        ? "Substituir as peças e limpar os dados do aluno deste rascunho? Suas reservas continuam iguais."
        : "Substituir as peças escolhidas pelo kit sugerido?";
      if (!window.confirm(mensagem)) return false;
    }
    procurar(linhasDoRascunho(nova));
    alterar({
      draft: nova,
      ...(importar ? { alunoNome: "", escola: "" } : {}),
    });
    setShowSizeWarning(false);
    clearError();
    trackEvent(importar ? "lista_reaberta" : "kit_sugerido");
    const passo = document.getElementById("passo-1");
    passo?.focus({ preventScroll: true });
    passo?.scrollIntoView({ block: "start" });
    return true;
  }

  function toggleItem(id: string) {
    alterarDraft((prev) => {
      const row = prev[id];
      const selected = !row.selected;
      return {
        ...prev,
        [id]: {
          ...row,
          selected,
          tamanho: selected ? row.tamanho : "",
          qty: selected ? Math.max(1, row.qty) : 1,
        },
      };
    });
    clearError();
  }

  function abrirAvulsa(id: string) {
    if (!draft[id].selected) toggleItem(id);
    mostrarPeca(id);
  }

  function changeQty(id: string, delta: number) {
    const { selected, tamanho, qty } = draft[id];
    if (selected && tamanho) procurar([{ itemId: id, tamanho, qty: Math.min(QTD_MAX, Math.max(1, qty + delta)) }]);
    alterarDraft((prev) => {
      const row = prev[id];
      if (!row.selected) return prev;
      return { ...prev, [id]: { ...row, qty: Math.min(QTD_MAX, Math.max(1, row.qty + delta)) } };
    });
  }

  function setTamanho(id: string, tamanho: Tamanho) {
    procurar([{ itemId: id, tamanho, qty: draft[id].qty }]);
    alterarDraft((prev) => ({ ...prev, [id]: { ...prev[id], tamanho } }));
    clearError();
  }

  function handleAdvance() {
    if (nextAction.kind === "guide") {
      setShowSizeWarning(nextAction.target.startsWith("item-"));
      setError(nextAction.message);
      const alvo = document.getElementById(nextAction.target);
      alvo?.focus({ preventScroll: true });
      alvo?.scrollIntoView({ block: nextAction.message ? "center" : "start" });
      return;
    }

    const validation = validateCarrinho(pedidoDoRascunho(rascunho, estoqueCentral));
    if (validation) {
      setError(validation);
      return;
    }

    procurar(lines);
    trackEvent("pedido_resumo");
    router.push("/pedido/resumo");
  }

  return (
    <>
      <PedidoHero direto={direto} />
      {linkInvalido && <p className="uj-error" role="alert">
        Não conseguimos abrir a lista deste link. Confira as peças abaixo ou use o código da lista.
      </p>}
      {delivery === "retirada" &&
        pontos.some((p) => p.id === rascunho.ponto) && (
          <div className="pontos">
            <small>
              Retirada em {pontos.find((p) => p.id === rascunho.ponto)?.nome}
            </small>
          </div>
        )}

      <InicioRapido usar={usarLista} />
      <section id="peca-avulsa" className="uj-avulsa" aria-labelledby="titulo-avulsa">
        <h2 id="titulo-avulsa">Só falta uma peça?</h2>
        <p>Escolha o modelo para ir direto aos tamanhos.</p>
        <div>
          {CATALOGO.map(item => (
            <button type="button" key={item.id} onClick={() => abrirAvulsa(item.id)}>
              {item.name}
            </button>
          ))}
        </div>
      </section>
      <section className="uj-section" id="passo-1" tabIndex={-1} aria-labelledby="escolha-pecas">
        <div className="uj-step-head">
          <span className="uj-step-num">1</span>
          <h2 id="escolha-pecas">{selectedCount ? "Confira as peças" : "Escolha as peças"}</h2>
        </div>
        <p className="uj-step-hint">
          {selectedCount ? "Ajuste os tamanhos, remova ou acrescente peças." : "Toque em “Escolher” e depois marque o tamanho."}
        </p>
        {(estoqueCentral || falhaEstoque) && (
          <div className="uj-consulta-saldo" role="status">
            <p>{falhaEstoque ? "Não foi possível consultar o estoque agora. Sua lista continua aqui."
              : `Estoque geral às ${consultado}. A quantidade pode mudar até a confirmação. Aguarde o aviso de retirada antes de ir à loja.`}</p>
            <button type="button" className="uj-link" disabled={consultando}
              onClick={() => atualizar(() => router.refresh())}>
              {consultando ? "Consultando…" : "Atualizar estoque"}
            </button>
          </div>
        )}
        <PedidoItemList
          aberta={aberta}
          saldos={estoqueCentral ? saldos : undefined}
          draft={draft}
          showSizeWarning={showSizeWarning}
          onToggle={toggleItem}
          onQty={changeQty}
          onTamanho={setTamanho}
        />
        <SizeGuide />
      </section>

      <section className="uj-section" id="passo-2">
        <div className="uj-step-head">
          <span className="uj-step-num">2</span>
          <h2>Como você quer receber?</h2>
        </div>
        <EntregaStep
          direto={direto}
          delivery={delivery}
          onDelivery={(value) => alterar({ delivery: value })}
          parceiros={!!pontos.length}
        />
        {delivery === "retirada" && pontos.length > 0 && (
          <div className="pontos">
            <Seletor
              pontos={pontos}
              valor={rascunho.ponto}
              onChange={(ponto) => alterar({ ponto })}
            />
            <Link href="/pontos">Ver endereços, horários e estoque</Link>
          </div>
        )}
      </section>

      <IncludedBanner />
      {provaSocial}

      {error ? (
        <p className="uj-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="uj-trust">
        <div className="uj-trust-badges">
          <span className="uj-trust-badge">✓ Troca de tamanho</span>
          <span className="uj-trust-badge">✓ Atendimento no WhatsApp</span>
          <span className="uj-trust-badge">✓ Feito em {SITE.city}</span>
        </div>
        <p>
          Ficou com dúvida em qualquer parte?{" "}
          {help.enabled ? (
            <a
              href={help.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent("click_whatsapp")}
            >
              Fale com a gente no WhatsApp
            </a>
          ) : (
            "Fale com a gente no WhatsApp."
          )}
        </p>
      </div>

      <div className="uj-sticky">
        <div className="uj-progress" aria-hidden>
          {progress.map((done, index) => (
            <span key={index} className={done ? "done" : undefined} />
          ))}
        </div>
        <div className="uj-sticky-row">
          <span className="uj-total">
            <span className="uj-total-value">
              {totalPieces > 0
                ? `${totalPieces} ${totalPieces === 1 ? "peça" : "peças"}`
                : "0 peças"}
              {aguardando.length > 0
                ? ` · ${aguardando.length} na fila de aviso`
                : ""}
            </span>
          </span>
          <button type="button" className="btn-primary" onClick={handleAdvance}>
            {nextAction.label}
          </button>
        </div>
      </div>
    </>
  );
}
