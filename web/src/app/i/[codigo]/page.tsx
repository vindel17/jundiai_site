import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { SITE, getWhatsAppUrl } from "@/lib/constants";
import { CODIGO_INDICACAO } from "@/lib/indicacao/regras";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { campanha } from "@/lib/voucher/campanha";

export const metadata: Metadata = {
  title: "Convite",
  description:
    "Escolha as peças e os tamanhos do uniforme escolar de Jundiaí.",
  robots: { index: false, follow: false },
};

export default async function ConvitePage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = await params;
  if (!CODIGO_INDICACAO.test(codigo)) notFound();

  if (supabaseConfigurado) {
    const supabase = await createSupabaseServerClient();
    await supabase.rpc("registrar_acesso_indicacao", { p_codigo: codigo });
  }

  const entrar = getWhatsAppUrl(`Vim pela indicacao ${codigo}`);
  const etapa = campanha();

  return (
    <AppShell>
      <main className="uj-page">
        <span className="uj-kicker">{SITE.credenciamento}</span>
        <h1 className="uj-page-title">Uma família te chamou</h1>
        <p className="uj-page-lead">
          {SITE.name} é {SITE.credenciamento.toLowerCase()} de {SITE.city}. {etapa.orientacao}
          {" "}Sua família também é bem-vinda à loja, sem hora marcada.
        </p>

        <div className="conta-acoes" style={{ marginTop: "1.2rem" }}>
          <a className="btn-primary" href={entrar}>
            Falar pelo WhatsApp
          </a>
          <Link href={etapa.href} className="btn-secondary">
            {etapa.acao}
          </Link>
        </div>
      </main>
    </AppShell>
  );
}
