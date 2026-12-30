import type { Metadata } from "next";
import Link from "next/link";
import { campanha } from "@/lib/voucher/campanha";
import { AppShell } from "@/components/app-shell";
import { DOMINIO_PADRAO } from "@/lib/config-publica";
import {
  APLICATIVO_VOUCHER,
  COMPRAS_VOUCHER,
  COMPRAS_VOUCHER_LABEL,
  CONSULTA_OFICIAL,
  CONSULTA_OFICIAL_LABEL,
  ESTUDANTES_PREVISTOS,
  FONTES_OFICIAIS,
  PAGINA_KIT_ESCOLAR,
  SUPORTE_APLICATIVO,
  VALOR_KIT_FEMININO,
  VALOR_KIT_MASCULINO,
} from "@/lib/voucher/fatos";

export const dynamic = "force-dynamic";

const TITULO = "Voucher do uniforme escolar de Jundiaí 2027";
const DESCRICAO = `A Prefeitura de Jundiaí informou que as compras com o crédito do uniforme escolar começam em ${COMPRAS_VOUCHER_LABEL}, pelo aplicativo ${APLICATIVO_VOUCHER}.`;
const TITULO_SEO = "Voucher do uniforme escolar em Jundiaí 2027 | Como comprar";
const DESCRICAO_SEO = `Veja os valores, as peças autorizadas e como usar o aplicativo ${APLICATIVO_VOUCHER} em lojas credenciadas de Jundiaí a partir de ${COMPRAS_VOUCHER_LABEL}.`;

export const metadata: Metadata = {
  title: { absolute: TITULO_SEO },
  description: DESCRICAO_SEO,
  alternates: { canonical: `https://${DOMINIO_PADRAO}/voucher-uniforme-jundiai` },
  openGraph: { title: TITULO_SEO, description: DESCRICAO_SEO, url: "/voucher-uniforme-jundiai", type: "article" },
};

export default function VoucherUniformeJundiaiPage() {
  const etapa = campanha();
  const aberta = etapa.fase === "reservas";
  return (
    <AppShell largo>
      <main className="uj-page">
        <article className="prose-legal mx-auto max-w-3xl">
          <h1 className="uj-page-title">{TITULO}</h1>
          <p className="uj-page-lead">{DESCRICAO}</p>
          <p>
            <em>Informações atualizadas em <time dateTime={CONSULTA_OFICIAL}>{CONSULTA_OFICIAL_LABEL}</time>, com base no Kit Escolar e nos comunicados da Prefeitura.</em>
          </p>

          <p><Link className="btn-primary" href={etapa.href}>{etapa.acao}</Link></p>
          <p><Link className="underline" href="/conta">Já reservei e quero consultar meu kit</Link></p>
          <p>A pré-reserva é opcional e não substitui o cadastro oficial do benefício.</p>

          <h2>O que é o voucher de uniforme escolar de Jundiaí?</h2>
          <p>A Prefeitura de Jundiaí lançou o programa de voucher para o uniforme escolar de 2027.</p>
          <p>
            O crédito fica no aplicativo e pode ser usado nas lojas credenciadas do município. A família escolhe onde comprar e quais peças levar, dentro do valor e das peças aprovadas pela Secretaria Municipal de Educação.
          </p>
          <p>O responsável não recebe o dinheiro na conta. A compra é feita na loja autorizada, e a loja presta contas à Prefeitura.</p>
          <p>Segundo a Secretaria Municipal de Educação, a previsão é atender <strong>{ESTUDANTES_PREVISTOS} estudantes</strong>.</p>

          <h2>Quem tem direito ao voucher escolar em 2027?</h2>
          <p>A página oficial do Kit Escolar informa que o benefício é para alunos matriculados na rede municipal de Jundiaí em 2027, nestas etapas:</p>
          <ul>
            <li>Educação Infantil II.</li>
            <li>Ensino Fundamental I.</li>
          </ul>
          <p>A confirmação de cada estudante segue os critérios da Prefeitura. A matrícula e o cadastro oficiais não são feitos neste site.</p>

          <h2>Quando o voucher de Jundiaí será liberado?</h2>
          <p>
            <strong>As compras começam em <time dateTime={COMPRAS_VOUCHER}>{COMPRAS_VOUCHER_LABEL}</time>, diretamente nas lojas credenciadas.</strong>
          </p>
          <p>Essa data está no anúncio da Prefeitura de 5 de dezembro de 2026. A relação de lojas, endereços e orientações fica na <a className="underline" href={PAGINA_KIT_ESCOLAR}>página oficial do Kit Escolar</a> e no aplicativo.</p>

          <h2>Qual aplicativo será utilizado?</h2>
          <p>
            O aplicativo é o <strong>{APLICATIVO_VOUCHER}</strong>, disponível para Android e Apple.
          </p>
          <p>No primeiro acesso, o responsável informa o CPF. Quem cuida de mais de um aluno vê todos os benefícios no mesmo acesso. O saldo aparece na tela principal. As lojas ficam no botão Onde Comprar, e o histórico, no Extrato. Na loja, a compra usa QR Code.</p>
          <p>
            Dificuldade para baixar ou usar o aplicativo: a Prefeitura indica a {SUPORTE_APLICATIVO.empresa}, no {SUPORTE_APLICATIVO.telefone}, {SUPORTE_APLICATIVO.horario}.
          </p>

          <h2>Qual é o valor do voucher de Jundiaí 2027?</h2>
          <p>O valor disponível por estudante, publicado pela Prefeitura:</p>
          <ul>
            <li>Kit feminino: <strong>{VALOR_KIT_FEMININO}</strong>.</li>
            <li>Kit masculino: <strong>{VALOR_KIT_MASCULINO}</strong>.</li>
          </ul>
          <p>A família compõe as peças de acordo com a necessidade do estudante, respeitando o padrão aprovado e o valor limite.</p>

          <h2>Quais peças a Prefeitura sugere no kit?</h2>
          <p>O kit sugerido na página oficial é:</p>
          <ul>
            <li>2 camisetas básicas unissex de manga curta.</li>
            <li>1 camiseta básica unissex de manga longa.</li>
            <li>1 blusa de agasalho unissex.</li>
            <li>1 calça de agasalho unissex.</li>
            <li>1 short-saia feminino ou 1 bermuda masculina.</li>
          </ul>
          <p>Essa lista é a sugestão da Prefeitura. A família pode ajustar a composição dentro do valor e das peças autorizadas.</p>

          <h2>Como escolher os tamanhos?</h2>
          <p>
            Compare uma peça que já serve com o <Link className="underline" href="/guia-de-tamanhos">guia de tamanhos</Link>.
            Você pode ajustar cada item separadamente e conferir as quantidades no resumo.
          </p>

          <h2>{aberta ? "Como faço uma pré-reserva?" : "Posso comprar sem ter reservado?"}</h2>
          {aberta ? (
            <p>A pré-reserva é gratuita e não obriga a comprar. Informe a escola e os tamanhos até 31 de dezembro de 2026.</p>
          ) : (
            <p>Sim. O período de reserva terminou. Você pode escolher as peças mesmo sem reserva. Se já fez uma, consulte a conta com o mesmo número de telefone.</p>
          )}
          <p>O site ajuda a escolher as peças. Para usar o benefício, confira o saldo no aplicativo e faça o pagamento na loja credenciada.</p>

          <h2>Perguntas frequentes</h2>
          <h3>O voucher poderá ser utilizado em qualquer loja?</h3>
          <p>Não. A compra é só nas lojas credenciadas do município. A Secretaria Municipal de Educação define essa rede. A lista fica no aplicativo, no botão Onde Comprar.</p>
          <h3>A pré-reserva garante o recebimento do voucher?</h3>
          <p>Não. A pré-reserva é um serviço comercial da Uniforme Jundiaí. A concessão do benefício, o cadastro e a liberação do crédito dependem da Prefeitura.</p>
          <h3>É obrigatório fazer pré-reserva?</h3>
          <p>Não. A pré-reserva oferecida pela Uniforme Jundiaí é opcional e não faz parte das exigências da Prefeitura para concessão do benefício.</p>
          <h3>Posso escolher tamanhos diferentes para cada peça?</h3>
          <p>Sim. Confira o tamanho de cada peça antes de concluir o pedido.</p>
          <h3>Onde consulto a liberação do crédito?</h3>
          <p>Consulte o saldo de cada estudante no aplicativo {APLICATIVO_VOUCHER}. A data divulgada para o início das compras é {COMPRAS_VOUCHER_LABEL}.</p>
          <h3>Tive problema na peça ou no aplicativo. Com quem falo?</h3>
          <p>Se houver um problema com a peça, fale primeiro com a loja em que comprou. Se não resolver, a orientação da Prefeitura é o 156 ou um órgão de defesa do consumidor. Problema no aplicativo: {SUPORTE_APLICATIVO.empresa}, {SUPORTE_APLICATIVO.telefone}.</p>

          <p><Link className="btn-primary" href={etapa.href}>{etapa.acao}</Link></p>

          <h2>Fontes oficiais</h2>
          <p>As informações sobre o programa foram consultadas nas publicações da Prefeitura de Jundiaí:</p>
          <ul>
            {FONTES_OFICIAIS.map((fonte) => (
              <li key={fonte.href}>
                <a className="underline" href={fonte.href}>{fonte.titulo}</a>
              </li>
            ))}
          </ul>

          <hr />
          <p>
            <strong>Sobre a Uniforme Jundiaí:</strong> somos uma empresa independente que comercializa uniformes escolares. Este site não pertence à Prefeitura de Jundiaí, à Secretaria Municipal de Educação ou às escolas municipais. As informações são disponibilizadas para orientação das famílias e podem ser atualizadas conforme novos comunicados oficiais.
          </p>
        </article>
      </main>
    </AppShell>
  );
}
