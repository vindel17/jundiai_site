"use client";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  startTransition,
  type ReactNode,
} from "react";
import { QRCodeSVG } from "qrcode.react";
import { executar } from "./acoes";
import type { Acao } from "@/lib/pontos/regras";

export function Formulario({
  acao,
  rotulo,
  campos = {},
  children,
  confirmar,
  sucesso = "Registro salvo.",
}: {
  acao: Acao;
  rotulo: string;
  campos?: Record<string, string | number>;
  children?: ReactNode;
  confirmar?: string;
  sucesso?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [msg, action, pending] = useActionState(
    async (prev: string, dados: FormData) => {
      const resultado = await executar(acao, prev, dados);
      if (resultado === "ok") formRef.current?.reset();
      return resultado;
    },
    "",
  );
  return (
    <form
      key={acao}
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || (confirmar && !window.confirm(confirmar))) return;
        const dados = new FormData(e.currentTarget);
        startTransition(() => action(dados));
      }}
    >
      {Object.entries(campos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <button disabled={pending}>{pending ? "Aguarde…" : rotulo}</button>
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

function Camera({ encerrar }: { encerrar: (codigo?: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let ativo = true,
      stream: MediaStream | undefined,
      timer: number | undefined;
    async function iniciar() {
      const { default: ler } = await import("jsqr");
      if (!ativo) return;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      const v = video.current;
      if (!v || !ativo) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      v.srcObject = stream;
      await v.play();
      if (!ativo) return;
      const c = document.createElement("canvas"),
        ctx = c.getContext("2d", { willReadFrequently: true })!;
      timer = window.setInterval(() => {
        if (!v.videoWidth) return;
        c.width = Math.min(800, v.videoWidth);
        c.height = Math.round((c.width * v.videoHeight) / v.videoWidth);
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const leitura = ler(
          ctx.getImageData(0, 0, c.width, c.height).data,
          c.width,
          c.height,
        );
        if (leitura) encerrar(leitura.data);
      }, 220);
    }
    iniciar().catch(() => {
      stream?.getTracks().forEach((t) => t.stop());
      if (ativo) setErro(true);
    });
    return () => {
      ativo = false;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [encerrar]);
  return (
    <>
      {erro ? (
        <p>Libere a câmera ou digite o código da etiqueta.</p>
      ) : (
        <video muted playsInline ref={video} />
      )}
      <button type="button" onClick={() => encerrar()}>
        Fechar câmera
      </button>
    </>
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
        Código do pacote
        <input
          name="etiqueta"
          ref={campo}
          required
          placeholder="Ou digite o código impresso"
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
