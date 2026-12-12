import type { Parceiro } from "@/lib/pontos/jornada";
export function Limites({ p }: { p: Parceiro }) {
  return (
    <>
      <label>
        Dias e horários de atendimento
        <input
          name="horario"
          required
          minLength={2}
          maxLength={150}
          defaultValue={p.horario}
          placeholder="Seg. a sex. das 9h às 18h e sáb. até 13h"
        />
      </label>
      <label>
        Quantos pacotes consegue receber por dia?
        <input
          name="diario"
          type="number"
          min={1}
          max={10000}
          required
          defaultValue={p.diario ?? ""}
        />
      </label>
      <label>
        Quantos pacotes cabem ao mesmo tempo?
        <input
          name="capacidade"
          type="number"
          min={1}
          max={10000}
          required
          defaultValue={p.capacidade ?? ""}
        />
      </label>
    </>
  );
}
