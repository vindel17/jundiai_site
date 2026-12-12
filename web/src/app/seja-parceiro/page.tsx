import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Simulador } from "./simulador";
import "./parceria.css";

export const metadata = {
  title: "Seja um ponto parceiro em Jundiaí",
  robots: { index: false },
  description:
    "Cadastre seu comércio como ponto de retirada e troca de uniformes escolares em Jundiaí.",
};

function Comercio() {
  return (
    <svg aria-hidden="true" viewBox="0 0 370 300" fill="none">
      <circle cx="185" cy="151" r="143" fill="#d2e7ff" />
      <path
        d="M25 269h319"
        stroke="#9ebfe5"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <rect x="51" y="85" width="269" height="181" rx="6" fill="white" />
      <rect x="69" y="117" width="132" height="128" rx="6" fill="#bcddf7" />
      <rect x="216" y="117" width="86" height="150" rx="5" fill="#174a88" />
      <rect x="226" y="126" width="66" height="100" rx="3" fill="#94c7f2" />
      <circle cx="280" cy="207" r="5" fill="#fff" />
      <path d="M46 84l16-39h247l16 39z" fill="#236bcb" />
      {["#1558b0", "#fff", "#1558b0", "#fff", "#1558b0", "#fff", "#1558b0"].map(
        (fill, i) => (
          <path
            key={i}
            d={`M${45 + 40 * i} 84h40v5a20 20 0 0 1-40 0z`}
            fill={fill}
          />
        ),
      )}
      <path d="M73 133h124" stroke="#275793" strokeWidth="4" />
      <path d="M131 147v-6a5 5 0 1 1 7-5" stroke="#275793" strokeWidth="3" />
      <path
        d="M117 146l-28 15 10 21 12-5v49h47v-49l12 5 10-21-28-15c-8 15-27 15-35 0"
        fill="white"
      />
      <path
        d="M117 146c8 15 27 15 35 0m-40 67h45"
        stroke="#1761b8"
        strokeWidth="6"
      />
      <circle cx="145" cy="175" r="6" fill="#ffc425" />
      <path d="M245 185h88v82h-88z" fill="#ffb942" />
      <path d="M245 185h88v18h-88z" fill="#f29334" />
      <path d="M280 185h18v37l-9-5-9 5z" fill="#fff2ce" />
      <path
        d="M300 19a32 32 0 0 0-32 32q0 23 32 54 32-31 32-54a32 32 0 0 0-32-32"
        fill="#f26522"
      />
      <circle cx="300" cy="51" r="12" fill="white" />
    </svg>
  );
}

export default function Pagina() {
  return (
    <AppShell largo>
      <main className="pontos uj-parceria">
        <div className="uj-chamada">
          <b>Parceiros · Jundiaí</b>
          <Link href="/parceiro">Já tenho cadastro →</Link>
        </div>
        <div className="uj-vitrine">
          <div>
            <h1>Seu comércio pode ser um ponto de retirada.</h1>
            <p>
              Facilite a retirada e a troca de pedidos no seu bairro. A central
              cuida do pagamento, da separação e da entrega até você.
            </p>
            <Link href="/parceiro" className="principal">
              Quero cadastrar meu comércio
            </Link>
          </div>
          <Comercio />
        </div>
        <div className="uj-valores">
          <div>
            <strong>R$ 4</strong>
            <b>por pacote entregue</b>
            <p>Nas compras diretas pelo site.</p>
          </div>
          <div>
            <strong>5%</strong>
            <b>por venda indicada</b>
            <p>Quando a família usa seu link e retira no seu ponto.</p>
          </div>
        </div>
        <div className="uj-liberdade">
          <h2>Você escolhe quando parar</h2>
          <p>
            Pause ou encerre a parceria quando quiser. Novas encomendas param na
            hora. Se houver pedidos ou trocas em aberto, combinamos com você a
            conclusão ou a coleta.
          </p>
        </div>
        <h2>Como começar</h2>
        <div className="uj-passos">
          {[
            [
              "Cadastre seu comércio",
              "Entre pelo WhatsApp, informe os horários e a capacidade e envie os documentos.",
            ],
            [
              "Prepare o espaço",
              "Após a aprovação, combine a rota, receba a grade de prova e faça o treinamento.",
            ],
            [
              "Ative seu ponto",
              "Confirme que está pronto. Use o celular para ler as etiquetas e conferir os códigos de retirada.",
            ],
          ].map(([titulo, texto], i) => (
            <div key={titulo}>
              <span>{i + 1}</span>
              <h3>{titulo}</h3>
              <p>{texto}</p>
            </div>
          ))}
        </div>
        <Simulador />
        <h2>Dúvidas sobre a parceria</h2>
        {[
          [
            "Preciso comprar estoque?",
            "Não. A central fornece a grade de prova e mantém o estoque de venda. Você precisa de espaço para as amostras e os pacotes e de um celular com internet.",
          ],
          [
            "Quais documentos devo separar?",
            "Comprovante de CNPJ, uma foto da fachada e uma do local onde pretende guardar os pacotes. A equipe confere a documentação e a demanda na região.",
          ],
          [
            "Como recebo pelas entregas e indicações?",
            "Após a aprovação, informe o nome do titular e a chave Pix na área do parceiro. Combine a data do repasse com a equipe. Cada pedido segue apenas uma das duas modalidades de remuneração.",
          ],
          [
            "Quando meu comércio aparece no site?",
            "Depois da aprovação, da preparação com a equipe e da sua confirmação de que já pode receber encomendas.",
          ],
          [
            "Posso ter atendentes?",
            "Sim. Autorize o WhatsApp de cada pessoa no painel. Cada atendente usa seu próprio acesso.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
        <Link href="/parceiro" className="principal">
          Começar meu cadastro
        </Link>
      </main>
    </AppShell>
  );
}
