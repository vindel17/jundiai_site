import { fraseContador } from "@/lib/reserva/contador";

export function ContadorKits({ total }: { total: number }) {
  const frase = fraseContador(total);
  if (!frase) return null;

  return (
    <p className="contador-kits">
      <strong>{frase.numero}</strong> {frase.resto}
      <small className="block">O histórico inclui ajustes da equipe e cancelamentos.</small>
    </p>
  );
}
