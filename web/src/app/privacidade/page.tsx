import Link from "next/link";
import { SiteFooter } from "@/components/site-chrome";
import { SiteTopbar } from "@/components/site-topbar";
import { DOMINIO_PADRAO } from "@/lib/config-publica";
import { SITE } from "@/lib/constants";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Política de privacidade",
  alternates: { canonical: `https://${DOMINIO_PADRAO}/privacidade` },
};

export default function PrivacidadePage() {
  return (
    <>
      <SiteTopbar />
      <main id="conteudo" tabIndex={-1} className="section-block">
        <article className="prose-legal mx-auto max-w-3xl px-4 sm:px-6">
          <p className="eyebrow">LGPD</p>
          <h1 className="section-title">Política de privacidade</h1>
          <p className="section-lead">
            Esta política descreve como {SITE.name} trata os dados pessoais
            coletados neste site.
          </p>

          <h2>1. Controlador</h2>
          <p>
            Os dados são tratados por {SITE.name}, operação de uniformes
            escolares da rede municipal de {SITE.city}, domínio {SITE.domain}.
          </p>

          <h2>2. Dados coletados</h2>
          <p>
            Na solicitação de etiquetas, podemos coletar: nome do responsável,
            WhatsApp, e-mail (opcional), endereço de entrega, nome ou iniciais do
            aluno, escola, turma (opcional), e parâmetros de origem de campanha
            (UTM / QR Code).
          </p>
          <p>
            Para saber quantas pessoas visitam o site e chegam até a reserva,
            usamos um cookie anônimo e contamos as etapas do atendimento pelo
            WhatsApp. Nessa contagem o telefone e o cookie são transformados em
            um código que não permite chegar de volta à pessoa. Podemos usar
            também o Google Analytics e o pixel da Meta para medir campanhas.
          </p>
          <p>
            Para planejar reposição e produção, contamos as consultas por peça,
            tamanho, quantidade, canal e dia, mesmo se faltar estoque. Um código
            diário ajuda a evitar repetições. Essa medição não guarda o nome,
            a escola ou o telefone da família e não gera pedido ou reserva.
          </p>

          <p>
            Se você pedir para reservar quando chegar, registramos a peça, o tamanho,
            a quantidade, sua preferência por uma oferta parcial e a autorização
            para contato no WhatsApp. Você pode sair da fila em Meus pedidos.
            A análise de reposição usa somente totais por produto e tamanho.
          </p>
          <p>
            Para pedidos nos pontos parceiros, registramos WhatsApp, aluno,
            escola, peças, valores, ponto escolhido e movimentações de retirada
            e troca. Ao abrir um link de parceiro, um cookie registra por até
            24 horas qual comércio indicou o pedido.
          </p>

          <p>
            No cadastro de parceiros, usamos os dados do responsável e do
            comércio, comprovante de CNPJ, fotos da fachada e do espaço de
            guarda para avaliar o atendimento. O responsável e a gestão podem
            consultar esses arquivos. Registramos os acessos e as decisões da
            análise. Após a aprovação, coletamos dados financeiros e de
            titularidade para administrar a parceria. Esses dados e as fotos
            da análise ficam fora da página pública.
          </p>
          <h2>3. Finalidades</h2>
          <ul>
            <li>Produzir e enviar o kit de etiquetas</li>
            <li>Comunicar status do pedido pelo WhatsApp</li>
            <li>Organizar retiradas, trocas e avisos de reposição solicitados</li>
            <li>Analisar demanda por escola e região</li>
            <li>Melhorar o atendimento e futuras campanhas</li>
          </ul>

          <h2>4. Bases legais</h2>
          <p>
            Tratamos os dados com base na execução de solicitação do titular
            (entrega do brinde) e, quando aplicável, no consentimento para
            comunicações.
          </p>

          <h2>5. Compartilhamento</h2>
          <p>
            Podemos compartilhar dados com prestadores essenciais (hospedagem,
            planilha de CRM, Correios/transportadora e ferramentas de mensagens),
            apenas para cumprir as finalidades acima.
          </p>

          <p>
            Os pontos parceiros consultam o número e a situação de cada pedido,
            a quantidade de pacotes e se a compra veio pelo link do próprio
            ponto. Os dados de contato da família ficam com a central.
            Publicamos nome, endereço, horários e amostras dos comércios ativos.
          </p>

          <h2>6. Retenção</h2>
          <p>
            Mantemos os dados pelo tempo necessário à operação do brinde, ao
            relacionamento comercial legítimo e a obrigações legais.
          </p>

          <h2>7. Direitos do titular</h2>
          <p>
            Você pode solicitar acesso, correção, exclusão ou oposição ao
            tratamento pelo WhatsApp da operação, identificado neste site.
          </p>

          <h2>8. Esclarecimento institucional</h2>
          <p>
            {SITE.name} <strong>não</strong> é um canal oficial da Prefeitura de {SITE.city},
            da Secretaria de Educação ou das escolas municipais.
          </p>

          <p className="mt-10">
            <Link href="/reserva" className="underline underline-offset-2">
              Voltar para a reserva
            </Link>
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
