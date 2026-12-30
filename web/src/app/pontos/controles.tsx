"use client";
import {
  useActionState,
  useRef,
  useState,
  startTransition,
  type ReactNode,
} from "react";
import { Camera } from "@/components/camera-qr";
import { QRCodeSVG } from "qrcode.react";
import { executar } from "./acoes";
import type { Acao } from "@/lib/pontos/regras";

export function Formulario({
  acao,
  rotulo,
  campos = {},
  children,
  confirmar,
  bloqueado = false,
  sucesso = "Registro salvo.",
}: {
  acao: Acao;
  rotulo: string;
  campos?: Record<string, string | number>;
  children?: ReactNode;
  confirmar?: string;
  bloqueado?: boolean;
  sucesso?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [msg, action, pending] = useActionState(
    async (prev: string, dados: FormData) => {
      const resultado = await executar(acao, prev, dados);
      if (resultado === "ok") {
        formRef.current?.reset();
        if (acao === "entrada") formRef.current?.querySelector<HTMLInputElement>("input[name=etiqueta]")?.focus();
      }
      return resultado;
    },
    "",
  );
  return (
    <form
      key={acao}
      method="post"
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (bloqueado || pending || (confirmar && !window.confirm(confirmar))) return;
        const dados = new FormData(e.currentTarget);
        startTransition(() => action(dados));
      }}
    >
      {Object.entries(campos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <button disabled={bloqueado || pending}>{pending ? "Aguarde…" : rotulo}</button>
      {msg && !pending && (
        <span role="status" className={msg === "ok" ? "salvo" : "alerta"}>
          {msg === "ok" ? sucesso : msg}
        </span>
      )}
    </form>
  );
}

export function QR({ valor, link = false }: { valor: string; link?: boolean }) {
  const [estado, setEstado] = useState("Copiar link");
  return (
    <div className="qr">
      <QRCodeSVG value={valor} size={link ? 180 : 126} marginSize={4} />
      <code>{valor}</code>
      {link && (
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(valor);
              setEstado("Link copiado");
            } catch {
              setEstado("Selecione e copie o link acima");
            }
          }}
        >
          {estado}
        </button>
      )}
    </div>
  );
}

export function Leitor({ ponto }: { ponto: string }) {
  const [aberta, abrir] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  function fechar(codigo?: string) {
    abrir(false);
    if (codigo && campo.current) {
      campo.current.value = codigo;
      campo.current.form?.requestSubmit();
    }
  }
  return (
    <Formulario
      acao="entrada"
      campos={{ ponto }}
      rotulo="Registrar entrada"
      sucesso="Entrada registrada. Confira os pacotes na lista."
    >
      {aberta ? (
        <Camera encerrar={fechar} />
      ) : (
        <button type="button" onClick={() => abrir(true)}>
          Ler QR com a câmera
        </button>
      )}
      <label>
        Etiqueta recebida da central
        <input
          name="etiqueta"
          ref={campo}
          required
          autoComplete="off"
          placeholder="Leia a etiqueta de entrada"
        />
      </label>
    </Formulario>
  );
}

export function Imprimir() {
  return (
    <button
      type="button"
      onClick={(e) => {
        const grupo = e.currentTarget.closest("details");
        grupo?.classList.add("imprimindo");
        window.print();
        grupo?.classList.remove("imprimindo");
      }}
    >
      Imprimir etiquetas
    </button>
  );
}
