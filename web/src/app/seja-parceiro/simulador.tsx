"use client";
import { useState } from "react";
import { formatBRL } from "@/data/catalogo";
import { ganhos } from "@/lib/pontos/jornada";
export function Simulador() {
  const [pacotes, setPacotes] = useState(30);
  const [vendas, setVendas] = useState(1400);
  return (
    <section className="uj-sim">
      <div>
        <span className="uj-kicker">Simule um mês</span>
        <h2>Quanto seu comércio pode receber?</h2>
        <p>
          Conte apenas entregas concluídas. Cada pedido entra em uma única
          modalidade.
        </p>
        <output aria-live="polite">
          {formatBRL(ganhos(pacotes, vendas * 100))}
        </output>
        <p>Estimativa ilustrativa. O volume de pedidos pode variar.</p>
      </div>
      <div>
        <label>
          Pacotes de compras diretas · {pacotes}
          <input
            type="range"
            min={0}
            max={500}
            value={pacotes}
            onChange={(e) => setPacotes(e.target.valueAsNumber)}
          />
        </label>
        <p>R$ 4 por pacote · {formatBRL(pacotes * 400)}</p>
        <label>
          Vendas indicadas pelo link · {formatBRL(vendas * 100)}
          <input
            type="range"
            min={0}
            max={30000}
            step={50}
            value={vendas}
            onChange={(e) => setVendas(e.target.valueAsNumber)}
          />
        </label>
        <p>5% sobre vendas com retirada aqui · {formatBRL(vendas * 5)}</p>
      </div>
    </section>
  );
}
