"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const horario = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  second: "2-digit", timeZone: "America/Sao_Paulo",
});

export function Prazo({ fim, servidor, children }: {
  fim: string;
  servidor: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const segundos = Math.ceil((Date.parse(fim) - servidor) / 1000);
  const [restam, atualizar] = useState(segundos);
  useEffect(() => {
    const inicio = Date.now();
    const intervalo = setInterval(() => {
      const saldo = segundos - Math.floor((Date.now() - inicio) / 1000);
      atualizar(saldo);
      if (saldo <= 0) {
        clearInterval(intervalo);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(intervalo);
  }, [segundos, router]);
  if (restam <= 0) return <p role="status">Prazo encerrado. Atualizando pedido…</p>;
  return (
    <>
      <div className="prazo-estoque">
        <strong role="timer">{Math.floor(restam / 60)}:{String(restam % 60).padStart(2, "0")}</strong>
        <span>Peças reservadas até {horario.format(Date.parse(fim))} (Brasília)</span>
      </div>
      {children}
    </>
  );
}
