import { notFound, redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { usuario, rede } from "@/lib/pontos/dados";
import { operacaoDisponivel } from "@/lib/pontos/liberacao";
import { listarReservasDoTelefone, reservasAtivas } from "@/lib/reserva/consultas";
import { comprasAbertas } from "@/lib/reserva/pedido";
import { revisaoSalva } from "@/lib/operacao/familia";
import { Revisao } from "./revisao";

export const metadata = {
  title: "Meu uniforme 2027",
  robots: { index: false, follow: false },
};

export default async function Uniforme({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ origem?: string }>;
}) {
  const { id } = await params;
  const user = await usuario("/conta/uniforme/" + encodeURIComponent(id));
  if (!user.phone || !user.phone_confirmed_at) notFound();
  const { linhas } = await listarReservasDoTelefone(user.phone);
  const reserva = reservasAtivas(linhas).find((linha) => linha.id === id);
  if (!reserva) notFound();

  const operacao = operacaoDisponivel();
  const { pontos, saldos, direto, erro, fila } = await rede("familia");
  const liberado = comprasAbertas();
  let falhaConsulta = erro;
  if (liberado && !erro) {
    // A consulta de rede já atualizou os prazos. Não abrir um segundo
    // fechamento nem oferecer pagamento por mensagem para o mesmo pedido.
    const { data: existente, error } = await createSupabaseAdminClient()
      .from("venda_ponto")
      .select("id")
      .eq("familia", user.id)
      .eq("reserva_id", reserva.id)
      .neq("estado", "cancelado")
      .maybeSingle();
    if (existente && !error) redirect("/conta/pedidos#pedido-" + existente.id);
    falhaConsulta = Boolean(error);
  }
  const { aluno, escola, kit, tamanhos, entrega } = reserva;
  const salvo = operacao ? await createSupabaseAdminClient().from("revisao_kit")
    .select("versao,tamanhos,canal,ponto").eq("reserva", id).eq("familia", user.id).maybeSingle()
    : { data: null, error: null };
  const rascunho = revisaoSalva.nullable().safeParse(salvo.data);
  const indisponivel = Boolean(salvo.error) || !rascunho.success;
  return (
    <Revisao
      key={id}
      comLista={(await searchParams)?.origem === "lista"}
      reserva={{ id, aluno, escola, kit, tamanhos, entrega }}
      fila={fila}
      operacao={operacao}
      liberado={liberado}
      rascunho={rascunho.data ?? null}
      falhaRevisao={indisponivel}
      pontos={operacao ? pontos : []}
      direto={operacao && direto}
      falhaEstoque={falhaConsulta || indisponivel}
      saldos={operacao && liberado && !falhaConsulta && !indisponivel && (direto || pontos.length) ? saldos : {}}
      venda={crypto.randomUUID()}
    />
  );
}
