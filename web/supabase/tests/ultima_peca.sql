-- As duas ordens possíveis de confirmação da última unidade. Use somente
-- uma base vazia descartável. Os dois caminhos disputam a mesma linha de saldo.
begin;
do $$
declare
  adm uuid:=gen_random_uuid(); mae uuid:=gen_random_uuid(); caixa uuid:=gen_random_uuid();
  solicitacao uuid:=gen_random_uuid(); hoje date:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
  produto jsonb:='{"itens":[{"sku":"blusa:P","qty":1,"preco":9715}]}';
  pedido jsonb; espera uuid;
begin
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"blusa:P","loja":1,"fora":0,"versao":0,"motivo":"início"}');
  update config_estoque set ativo=true,pdv_ativo=true,limite_loja=4;
  pedido:=produto||jsonb_build_object('canal','loja','venda',solicitacao,'total',9715,'escola','Teste','aluno','Teste');
  perform operar_balcao(caixa,'3','reter',produto);
  begin
    perform solicitar_separacao_loja(mae,'5511000000001',pedido);
    assert false,'site utilizou peça retida no balcão';
  exception when raise_exception then assert sqlerrm like 'Saldo insuficiente%'; end;
  assert not exists(select from venda_ponto where id=solicitacao);
  perform operar_balcao(gen_random_uuid(),'3','cancelar',jsonb_build_object('ref',caixa,'semDebito','sim'));
  assert (select saldo=1 and loja=1 and reservado=0 and reservado_loja=0 from saldo_central where sku='blusa:P');
  perform solicitar_separacao_loja(mae,'5511000000001',pedido);
  begin
    perform operar_balcao(gen_random_uuid(),'3','reter',produto);
    assert false,'balcão utilizou peça comprometida pelo site';
  exception when raise_exception then assert sqlerrm like 'Quantidade indisponível%'; end;
  assert (select saldo=0 and loja=0 and reservado=1 and reservado_loja=1 from saldo_central where sku='blusa:P');
  assert (select count(*)=1 from interno.venda_balcao);
  perform operar_ponto('cancelar',mae,'',false,pedido);
  -- Uma retenção temporária que vence deve chamar a fila antes de voltar ao público.
  pedido:=pedido||jsonb_build_object('venda',gen_random_uuid());
  perform operar_ponto('pedido',mae,'5511000000001',false,pedido);
  perform configurar_reposicao(adm,gen_random_uuid(),jsonb_build_object('de',hoje,'ate',hoje+8,
    'abre','09:00','fecha','17:00','dias','["1","2","3","4","5","6","7"]'::jsonb));
  perform configurar_reposicao(adm,gen_random_uuid(),'{"ativa":true}');
  espera:=operar_fila_peca(gen_random_uuid(),'5511000000002','entrar','{"sku":"blusa:P","qtd":1,"aceito":"sim"}');
  update venda_ponto set expira_em=now()-interval '1 minute' where id=(pedido->>'venda')::uuid;
  perform expirar_estoque();
  perform expirar_estoque();
  assert (select estado='oferta' from interno.fila_peca where id=espera);
  assert (select saldo=0 and loja=0 and reservado=1 and reservado_loja=1 from saldo_central where sku='blusa:P');
  assert (select count(*)=1 from interno.oferta_peca where fila=espera);
end $$;
rollback;
