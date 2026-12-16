import { notFound } from "next/navigation";
import { usuario, rede } from "@/lib/pontos/dados";
import { listarReservasDoTelefone, reservasAtivas } from "@/lib/reserva/consultas";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { Revisao } from "./revisao";

export const metadata = {
  title: "Meu uniforme 2027",
  robots: { index: false, follow: false },
};

export default async function Uniforme({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await usuario("/conta/uniforme/" + encodeURIComponent(id));
  if (!user.phone || !user.phone_confirmed_at) notFound();
  const { linhas } = await listarReservasDoTelefone(user.phone);
  const reserva = reservasAtivas(linhas).find((linha) => linha.id === id);
  if (!reserva) notFound();

  const { pontos, saldos, direto, erro } = await rede();
  const { aluno, escola, kit, tamanhos, entrega } = reserva;
  return (
    <Revisao
      key={id}
      reserva={{ id, aluno, escola, kit, tamanhos, entrega }}
      liberado={comprasAbertas()}
      pontos={pontos}
      direto={direto}
      falhaEstoque={erro}
      saldos={saldos}
      venda={crypto.randomUUID()}
    />
  );
}
