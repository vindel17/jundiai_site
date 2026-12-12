"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { documentos, type TipoDocumento } from "@/lib/pontos/jornada";
import { maxArquivo } from "@/lib/pontos/arquivo";

export function Upload({
  tipo,
  ponto,
  enviado,
}: {
  tipo: TipoDocumento;
  ponto: string;
  enviado: boolean;
}) {
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const router = useRouter();
  const url = "/api/parceiro/documento?ponto=" + ponto + "&tipo=" + tipo;
  return (
    <div className="linha">
      <label>
        {documentos[tipo]} · {enviado ? "Enviado" : "Pendente"}
        <input
          type="file"
          disabled={enviando}
          accept={
            "image/jpeg,image/png,image/webp" +
            (tipo === "cnpj" ? ",application/pdf" : "")
          }
          onChange={async (e) => {
            const input = e.currentTarget;
            const f = input.files?.[0];
            if (!f) return;
            input.value = "";
            if (f.size > maxArquivo) {
              setMsg("Arquivo acima de 5 MB.");
              return;
            }
            setEnviando(true);
            setMsg("Enviando…");
            try {
              const r = await fetch(url, {
                method: "POST",
                headers: { "x-uj-envio": "documento" },
                body: f,
              });
              const data = await r.json();
              setMsg(r.ok ? "Arquivo salvo." : data.erro);
              if (r.ok) router.refresh();
            } catch {
              setMsg("Falha de conexão. Confira o arquivo antes de repetir.");
            } finally {
              setEnviando(false);
            }
          }}
        />
      </label>
      {enviado && (
        <a href={url} download>
          Baixar arquivo atual
        </a>
      )}
      <span role="status">{msg}</span>
    </div>
  );
}
