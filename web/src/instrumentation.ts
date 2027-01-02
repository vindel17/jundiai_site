/**
 * Diagnóstico de ambiente no boot do servidor.
 *
 * Nenhuma dessas variáveis quebra o build quando falta: o site sobe, o deploy
 * fica verde e o problema só aparece quando um cliente clica num botão morto.
 * O log abaixo antecipa isso para o momento do deploy.
 */

import { siteUrl, siteUrlConfigurada, whatsappNumero } from "@/lib/config-publica";
import { telefonesComAcesso } from "@/lib/reserva/equipe";
import { operacaoDisponivel, separacaoHabilitada } from "@/lib/pontos/liberacao";

type Checagem = {
  nome: string;
  ok: boolean;
  impacto: string;
};

function definida(valor: string | undefined) {
  return Boolean(valor?.trim());
}

function checagens(): Checagem[] {
  return [
    {
      nome: "NEXT_PUBLIC_WHATSAPP_NUMBER",
      ok: whatsappNumero() !== null,
      impacto: "ausente ou com número de exemplo — os CTAs de WhatsApp somem do site",
    },
    {
      nome: "NEXT_PUBLIC_SITE_URL",
      ok: siteUrlConfigurada(),
      impacto: `caindo no padrão ${siteUrl()} — links e fotos do agente podem apontar para o host errado`,
    },
    {
      nome: "NEXT_PUBLIC_SUPABASE_URL",
      ok: definida(process.env.NEXT_PUBLIC_SUPABASE_URL),
      impacto: "login, doação e conta ficam indisponíveis",
    },
    {
      nome: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      ok:
        definida(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
        definida(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      impacto: "login, doação e conta ficam indisponíveis",
    },
    {
      nome: "SUPABASE_SERVICE_ROLE_KEY",
      ok: definida(process.env.SUPABASE_SERVICE_ROLE_KEY),
      impacto: "o agente do WhatsApp não consegue ler nem gravar dados",
    },
    {
      nome: "WHATSAPP_PHONE_NUMBER_ID",
      ok: definida(process.env.WHATSAPP_PHONE_NUMBER_ID),
      impacto: "nenhuma mensagem sai pela Cloud API (OTP e alertas)",
    },
    {
      nome: "WHATSAPP_ACCESS_TOKEN",
      ok: definida(process.env.WHATSAPP_ACCESS_TOKEN),
      impacto: "nenhuma mensagem sai pela Cloud API (OTP e alertas)",
    },
    {
      nome: "SEND_SMS_HOOK_SECRET",
      ok: definida(process.env.SEND_SMS_HOOK_SECRET),
      impacto: "o código de login não é entregue pelo WhatsApp",
    },
    {
      nome: "WHATSAPP_APP_SECRET",
      ok: definida(process.env.WHATSAPP_APP_SECRET),
      impacto: "o webhook do agente rejeita as mensagens recebidas",
    },
    {
      nome: "WHATSAPP_WEBHOOK_VERIFY_TOKEN",
      ok: definida(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN),
      impacto: "a Meta não consegue validar o webhook do agente",
    },
    {
      nome: "WHATSAPP_VOUCHER_TEMPLATE",
      ok: process.env.WHATSAPP_VOUCHER_TEMPLATE?.trim() === "voucher_2027_liberado",
      impacto: "o envio do aviso do voucher está desativado",
    },
    {
      nome: "EQUIPE_ADMIN",
      ok: telefonesComAcesso("atendimento").length > 0,
      impacto: "ninguém recebe o aviso de conversa nova na fila do WhatsApp",
    },
    {
      nome: "ANTHROPIC_API_KEY",
      ok: definida(process.env.ANTHROPIC_API_KEY),
      impacto: "o atendimento por IA no WhatsApp cai direto na fila da equipe",
    },
    {
      nome: "NEXT_PUBLIC_GA_ID",
      ok: definida(process.env.NEXT_PUBLIC_GA_ID),
      impacto: "sem Google Analytics: nenhuma conversão é medida",
    },
    {
      nome: "NEXT_PUBLIC_META_PIXEL_ID",
      ok: definida(process.env.NEXT_PUBLIC_META_PIXEL_ID),
      impacto: "sem Meta Pixel: campanhas ficam sem otimização",
    },
  ];
}

export function register() {
  // A validade independe da fila de WhatsApp. Consultas e novos pedidos também liberam vencidos.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    if (process.env.NODE_ENV === "production") {
      console.info(`[atendimento] Operação de pedidos: ${operacaoDisponivel() ? "ligada" : "desligada"}. Separação antecipada: ${separacaoHabilitada() ? "liberada para consulta" : "desligada"}.`);
      if (process.env.RENDER_SERVICE_ID) {
        setTimeout(async () => {
          const { verificarColeta } = await import("./lib/estoque/registro");
          await verificarColeta();
        }, 7000).unref();
      }
      // Aguardar a inicialização sem bloquear o site nem enviar mensagens.
      setTimeout(async () => {
        try {
          const { conferirCanal } = await import("./lib/whatsapp/graph");
          console.info("[atendimento]", await conferirCanal(whatsappNumero(), siteUrl()));
        } catch {
          console.warn("[atendimento] Não foi possível verificar o canal da Meta.");
        }
      }, 5000).unref();
    }
    setInterval(async () => {
      try {
        const { adminConfigurado, createSupabaseAdminClient } = await import("./lib/supabase/admin");
        if (adminConfigurado()) {
          await createSupabaseAdminClient().rpc("expirar_estoque").throwOnError();
          if (separacaoHabilitada()) {
            const { processarReposicao } = await import("./lib/estoque/avisos");
            if (!(await processarReposicao())) console.warn("[estoque] Pendências na fila de reposição.");
          }
        }
      } catch {
        console.warn("[estoque] Falha ao liberar reservas vencidas.");
      }
    }, 60000).unref();
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.PONTOS_FILA_ATIVA === "1" && process.env.NEXT_PHASE !== "phase-production-build") {
    setInterval(async () => {
      try {
        const { enviarAvisos, enviarCadastros } = await import("./lib/pontos/avisos");
        if (!(await Promise.all([enviarAvisos(),enviarCadastros()])).every(Boolean)) console.warn("[pontos] Avisos pendentes. Confira os modelos e a conexão.");
      } catch {
        console.warn("[pontos] Falha ao processar a fila.");
      }
    }, 60000).unref();
  }
  const pendentes = checagens().filter((item) => !item.ok);
  if (pendentes.length === 0) return;

  const linhas = pendentes.map((item) => `  - ${item.nome}: ${item.impacto}`);
  console.warn(
    [
      `[config] ${pendentes.length} variável(is) de ambiente pendente(s):`,
      ...linhas,
    ].join("\n"),
  );
}
