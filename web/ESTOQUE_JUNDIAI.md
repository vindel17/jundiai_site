# Gestão de estoque de Jundiaí

## Acessos e abertura

- A administração usa [Gestão de estoque](https://uniformejundiai.com.br/equipe/estoque) para conferir os locais, decidir remessas e acompanhar a produção. A [procura](https://uniformejundiai.com.br/equipe/procura) permite filtrar por canal, dia, semana e mês. Quem tem apenas perfil de balcão ou produção no site não entra na gestão.
- O caixa físico usa o perfil exclusivo `PARCEIRO_JUNDIAI` no Apontamento. A conta da loja não recebe perfil de equipe nem login administrativo no site. A área de pontos de retirada do site é outro serviço. Nunca use essa área como caixa de Jundiaí.
- O PDV solicita exclusivamente saldo local, alertas de mínimo local, remessas que a loja precisa conferir e atendimentos presenciais da sua unidade. Não há parâmetro de canal ou depósito fornecido pelo navegador. A vitrine pública pode ser visitada por qualquer pessoa e mostra somente o agregado disponível quando a operação está liberada.
- Enquanto o banco aguarda atualização, a gestão continua com a tabela de vínculos e a leitura de procura. O site guarda a procura em armazenamento privado. A migração 0030 lê esse histórico junto com os novos registros e deduplica os sinais. Não apague o bucket.

## Instalação do banco

Confira o projeto de Jundiaí no Supabase. Na pasta `web`, o comando `node scripts/instalar-estoque.mjs --verificar` imprime uma consulta de leitura para conferir as versões 0023 a 0034. Verifique os arquivos aplicados, pois os marcadores sozinhos não comprovam a integridade de uma instalação parcial.

Com 0023 instalada, as seguintes ausentes e o site fechado, use `node scripts/instalar-estoque.mjs --base=23` para montar o SQL. Para uma base com 0024 a 0029 já instaladas, use `--base=29`. Se 0030 foi aplicada de forma independente, acrescente `--procura-instalada`. O gerador aceita as bases intermediárias em sequência. O comando só imprime SQL. A instalação usa uma transação, confere os bloqueios e aborta se os marcadores mudaram. Em caso de falha, confira a reversão e diagnostique a divergência antes de repetir. Os arquivos de `supabase/tests` são exclusivos de banco descartável.

Mantenha `OPERACAO_PEDIDOS`, `SEPARACAO_ANTECIPADA`, `PONTOS_FILA_ATIVA` e `REPOSICAO_AVISOS` em zero durante a implantação. Mantenha vendas, fila e PDV desligados no banco. A instalação não preenche contagens, não cobra, não emite nota e não envia avisos.

## Preparação do caixa e dos saldos

Para consultar e registrar procura, configure `JUNDIAI_DEPOSITO_ID` no servidor do Apontamento e o mesmo segredo aleatório de pelo menos 32 bytes em `JUNDIAI_PDV_CONSULTA_TOKEN` nos dois servidores. Deixe `JUNDIAI_PDV_TOKEN` ausente. A chave de consulta tem prioridade, limita a resposta ao saldo local e bloqueia abertura, vendas, recebimentos e retenções. A procura funciona antes da vinculação dos códigos e da contagem. Confira o registro de inicialização do Apontamento sem criar visitas de teste em produção.

### Preparação para uma futura abertura, com autorização separada

1. Baixe [a tabela de vínculos](public/vinculo-pdv-jundiai.xlsx) e preencha a coluna F com os códigos reais do Apontamento. Cole E8 até F67 na aba **Códigos do PDV** para conferir os pares e gerar as variáveis privadas `JUNDIAI_MAPA_SKUS` e `JUNDIAI_VOUCHER_SKUS`. A planilha separa duplicatas. A tela também valida o formato. Um vínculo não cadastra o produto no ERP.
2. No Apontamento, confira o cadastro do depósito, a unidade, os operadores exclusivos e os preços de cada produto. Somente após a autorização para movimentar, retire a chave de consulta e use um novo segredo aleatório de pelo menos 32 bytes em `JUNDIAI_PDV_TOKEN` nos dois servidores. Nunca publique esse valor na planilha ou no frontend. Confira as instruções de `docs/ESTOQUE_JUNDIAI.md` no Apontamento.
3. Na aba **Contar e movimentar**, conte cada uma das 60 variações. Inclua as peças aptas guardadas sem pagamento e as protegidas para troca. Exclua avarias, mostruário, peças já pagas e peças em trânsito. Separe compromissos manuais e registre os bloqueios antes de abrir. Uma contagem inferior aos compromissos suspende o tamanho para revisão. O histórico conserva alterações, origem e referência.
4. O livre geral soma loja e fora. As peças da loja são parte desse total. Pedidos do site consomem primeiro o livre fora da loja. Se precisarem da loja, a reserva tira essa parte do balcão no mesmo instante. A gestão deve recolher fisicamente as peças comprometidas indicadas na coluna **Para o site**. Cancelamentos dependem da conferência de devolução quando já houve manuseio. O caixa só retém o livre da loja. Uma retenção em dúvida permanece até a conciliação pelo operador.
5. Defina mínimo e alvo por variação. Quando o saldo local chega ao mínimo, a sugestão de envio desconta remessas e respeita o saldo livre fora. Confirmar saída move a peça para trânsito. A loja confere a remessa inteira e só então as unidades retornam ao livre. Se voltar, registre a devolução física.
6. Defina prazo em dias corridos, segurança geral e ritmo opcional. Abra um lote apenas após aprovação. Registre alterações de data e entradas parciais. A tela de produção considera as unidades ainda pendentes, sem somar novamente as conferidas. A previsão usa o ritmo manual ou peças de pedidos ainda válidos nos últimos sete dias divididas por sete. Um histórico curto pode subestimar o pico. Sem pedidos e sem hipótese, não há projeção. A segurança de planejamento não é um bloqueio físico.
7. Use **Kits e listas** para avaliar pré-reservas sem pedido. A simulação limita-se às primeiras 5 mil listas, na ordem de entrada. Cada kit concluído consome a sua parte do saldo apenas na simulação. Confira capacidade de produção e matéria-prima. A sugestão respeita a ordem de chegada e não garante um máximo matemático.
8. Na abertura e na troca de turno, confira as pendências e analise as prioridades. A IA, quando acionada com a chave do atendimento configurada, ordena sugestões calculadas com dados agregados. Se falhar, a ordem do sistema continua disponível. Nenhuma análise autoriza um movimento. Confira no fechamento as vendas do caixa, remessas, trocas, falhas de contato e divergências.

## Reserva gratuita e avisos

A liberação é separada. Após ensaiar a operação, cadastre os dias e horários reais de atendimento, feriados e limite de sacolas. Revise periodicamente os próximos dias. Use o horário de Brasília. O aviso informativo não retém saldo. A fila oferece uma reserva com aceite e preferência de quantidade parcial. O excedente fica livre após as ofertas. As duas horas de resposta consideram apenas o expediente e a entrega confirmada pode estender a janela. A oferta sem contato confirmado volta para a fila em pausa. A família pode retomar pelo pedido sem perder a prioridade.

A confirmação de sacola pronta precisa chegar ao WhatsApp para iniciar a guarda até o fim do próximo dia de atendimento. Uma prorrogação depende de vaga. Falhas exigem revisão. O vencimento de uma sacola pede retorno físico e não devolve a peça automaticamente. Pedidos anteriores preservam suas condições. Confirme os modelos de WhatsApp e a recepção do webhook antes de abrir. O envio depende das liberações do servidor e da operação. Não use o envio real como teste.

## Validação antes da abertura

Faça o ensaio em banco isolado. Confira as permissões com as contas reais de teste da administração e do operador. Teste um único exemplar disputado pelo site e pelo PDV em duas conexões, as duas ordens de cancelamento, repetição de chamadas, recebimento parcial, pagamento em análise e devolução de sacola. O roteiro `supabase/tests/ultima_peca.sql` cobre as duas ordens em sequência. Faça também a disputa simultânea antes do piloto.
