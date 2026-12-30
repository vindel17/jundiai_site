"use client";

import { useEffect, useRef, useState } from "react";

export function Camera({ encerrar }: { encerrar: (codigo?: string) => void }) {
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
        if (!v.videoWidth || !v.videoHeight) return;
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
        <p>Não foi possível ler com a câmera. Digite o código ou confira a permissão do navegador.</p>
      ) : (
        <video muted playsInline ref={video} />
      )}
      <button type="button" onClick={() => encerrar()}>
        Fechar câmera
      </button>
    </>
  );
}
