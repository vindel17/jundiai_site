# Operação dos pontos parceiros

## Preparação

1. Aplique em ordem `supabase/migrations/0021_pontos.sql` e `supabase/migrations/0022_jornada_parceiro.sql` no Supabase com Storage habilitado antes da publicação. Os objetos são privados e a aplicação valida o usuário antes de executar as operações com a chave de serviço. O ensaio em `supabase/tests/pontos.sql` usa uma base vazia com os papéis do Supabase e desfaz os registros no final.
2. Confira o login por WhatsApp, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, as chaves do Supabase e `EQUIPE_ADMIN`. A chave `SUPABASE_SERVICE_ROLE_KEY` fica exclusivamente no servidor.
3. Cadastre os três modelos de mensagem em português do Brasil e configure os nomes aprovados nas variáveis abaixo. Use parâmetros posicionais no corpo, sem cabeçalho variável. Mantenha as credenciais da Cloud API já usadas pelo site.
4. No serviço Node do Render, configure `PONTOS_FILA_ATIVA=1` para processar a fila a cada minuto. A entrada do pacote e a atualização de saldo também iniciam um lote imediatamente. Cada lote de pedidos processa até 15 mensagens. A fila de parceiros processa até dez por vez e aguarda dez minutos antes de repetir uma tentativa. Há intervalo mínimo de cinco minutos entre tentativas. O registro de envio indica aceite pela API. Falhas após o aceite precisam ser verificadas na Meta. Uma interrupção entre o aceite e a gravação pode causar reenvio.
5. Em `/equipe/pontos`, confira os preços definidos em `src/data/catalogo.ts` antes de abrir vendas e lance o saldo inicial por tamanho. O saldo começa em zero e é exclusivo do fluxo de pontos. Não há sincronização com Tiny, reservas ou vendas de entrega em casa. A central deve conciliar esses canais.
6. Faça um teste com números da equipe, inclusive leitura da etiqueta em celular por HTTPS, antes de divulgar os links.

## Modelos de WhatsApp

**WHATSAPP_RETIRADA_TEMPLATE** usa número curto do pedido, nome público, endereço, horário e código de retirada, nessa ordem.

> Seu pedido #{{1}} chegou ao ponto {{2}}. Retire em {{3}}, no horário {{4}}. Confira todos os pacotes e informe o código {{5}} somente no balcão.

**WHATSAPP_ESTOQUE_TEMPLATE** usa peça e tamanho.

> A peça {{1}}, tamanho {{2}}, voltou ao estoque do Uniforme Jundiaí. Consulte a disponibilidade em uniformejundiai.com.br/pontos. Este aviso não reserva a peça.

**WHATSAPP_PARCEIRO_TEMPLATE** usa um corpo fixo sem parâmetros. A fila é alimentada por decisões da gestão, conclusão da preparação e encerramento pela central. Sem modelo configurado, o andamento continua disponível pelo login.

> Seu cadastro de ponto parceiro teve uma atualização. Entre com o WhatsApp cadastrado em uniformejundiai.com.br/parceiro para acompanhar.

## Ativação do comércio

- A página pública fica em `/seja-parceiro`. Os dois botões abrem `/parceiro`, que decide entre cadastro, acompanhamento e painel. Há um responsável por comércio e um vínculo de atendente por WhatsApp. A tela de atendimento não exibe documentos nem valores de repasse.
- O cadastro pede identificação, endereço, limites, comprovante de CNPJ, fotos da fachada e do espaço e aceite das condições. O CNPJ tem validação local dos dígitos. A gestão confere a titularidade e a situação da empresa. A correção de uma foto conserva os arquivos restantes.
- O bucket privado `parceiros-privado` recebe arquivos de até 5 MB. A API confere o vínculo e o formato, registra as consultas e entrega arquivos para download. Conferir permissões reais de Storage e validar retenção, descarte de arquivos, termos e calendário de repasses antes de receber documentos em produção. A retirada de candidatura não apaga documentos automaticamente.
- Em `/equipe/pontos`, decidir entre aprovação para preparação, espera por demanda, correção e recusa. A aprovação libera o cadastro do Pix. A central verifica repasse e rota, registra amostras e confirma o treinamento. O responsável dá a última confirmação para publicar. Pontos já ativos ficam ativos.
- A pausa impede novas encomendas e trocas e mantém o atendimento existente. O parceiro solicita coleta no encerramento com pendências. A transferência física e o acerto financeiro são coordenados pela gestão. Os limites diários e de armazenamento são declarados e consultados na operação. Não há reserva automática de vagas por data.
- No painel ativo, a equipe pode gerar um QR com peça, quantidade e tamanho de cada produto para a família revisar em seu celular. O link carrega uma seleção por produto, sem dados pessoais e sem reserva antecipada do saldo.

## Do cadastro à entrega

- Em `/parceiro`, o responsável entra pelo WhatsApp. Há um comércio por conta. A central confere o endereço, entrega a grade de prova e registra as amostras antes da ativação pelo responsável. As amostras não consomem o saldo de venda.
- Em `/pontos`, a família escolhe o comércio. O botão público é venda direta. O QR e o link `/p/<id>` do parceiro atribuem a indicação por até 24 horas no mesmo navegador. Vale o último link, para um pedido no mesmo ponto, sem autoindicação. Ao registrar o pedido, o navegador descarta o convite.
- Em `/conta/pedidos`, a família combina o pagamento por WhatsApp. A central confere o saldo e o pagamento, informa a quantidade de pacotes e imprime as etiquetas. A confirmação desconta o estoque atomicamente. Antes dela, a família ou a equipe pode cancelar. A previsão de um dia útil é informativa.
- O comércio lê cada etiqueta. O último pacote libera o aviso. Na entrega, o atendente seleciona o número do pedido e digita o código da família. A entrega é integral. O sistema credita R$ 4 por pacote ou 5% do total indicado, sem somar modalidades. O repasse financeiro é manual.
- A família pode solicitar troca em qualquer ponto ativo. Deve conservar a etiqueta, embalar as peças e informar número do pedido e código de troca. O ponto registra o recebimento. A central confere as peças, combina a reposição, ajusta o saldo e marca a troca resolvida.
- O ponto pode encerrar imediatamente sem pendências. Com pedidos ou trocas em aberto, deixa de aceitar novos pedidos e aparece com saída solicitada em `/equipe/pontos`. A gestão conclui após resolver as pendências e combina a devolução das amostras.
