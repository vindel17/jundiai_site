-- Somente banco de teste com as migrações novas.
begin;
do $$
declare
  adm uuid:=gen_random_uuid(); mae uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid(); vid uuid:=gen_random_uuid();
  ordem uuid:=gen_random_uuid(); remessa uuid:=gen_random_uuid(); evento uuid:=gen_random_uuid();
  k text:='calca:16'; s saldo_central; info jsonb; dados jsonb; pedido jsonb; versao_antes int;
begin
  assert not has_function_privilege('anon','public.painel_balcao(int)','EXECUTE');
  assert not has_function_privilege('authenticated','public.operar_balcao(uuid,text,text,jsonb)','EXECUTE');
  assert not has_function_privilege('authenticated','public.gerir_estoque(uuid,uuid,text,jsonb)','EXECUTE');
  assert not has_function_privilege('service_role','public.solicitar_separacao_loja_0029(uuid,text,jsonb)','EXECUTE');
  assert not has_table_privilege('service_role','public.saldo_central','update');
  assert not has_table_privilege('authenticated','interno.venda_balcao','select');
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"calca:16","versao":0,"loja":2,"fora":5,"motivo":"piloto"}');
  perform gerir_estoque(gen_random_uuid(),adm,'politica','{"sku":"calca:16","versao":1,"minimo":2,"alvo":4,"seguranca":1,"prazo":4,"ritmo":2}');
  perform operar_ponto('abrir_estoque',adm,'',true,'{}');
  perform operar_ponto('limite_loja',adm,'',true,'{"quantidade":5}');
  perform gerir_estoque(gen_random_uuid(),adm,'habilitar_pdv','{"ativo":true}');
  assert (select saldo=7 and loja=2 and versao=2 from saldo_central where sku=k);
  begin
    perform operar_ponto('estoque',adm,'',true,'{"sku":"calca:16","anterior":7,"quantidade":9}');
    assert false,'contagem genérica em controle por local';
  exception when raise_exception then null; end;
  pedido:=jsonb_build_object('venda',vid,'aluno','Familia privada','escola','Escola teste','canal','loja','total',43080,
    'itens',jsonb_build_array(jsonb_build_object('sku',k,'qty',6,'preco',7180)));
  perform solicitar_separacao_loja(mae,'5511222222222',pedido);
  assert (select saldo=1 and loja=1 and reservado=6 and reservado_loja=1 from saldo_central where sku=k);
  info:=painel_balcao();
  assert info->'vendas'='[]' and info->'grade'='[{"sku":"calca:16","livre":1,"baixo":true}]'::jsonb;
  assert info::text not like '%'||vid||'%' and info::text not like '%Familia privada%';
  dados:='{"itens":[{"sku":"calca:16","qty":1,"preco":7180}]}';
  begin
    perform operar_balcao(gen_random_uuid(),'25','reter','{"itens":[{"sku":"calca:16","qty":2,"preco":7180}]}');
    assert false,'vendeu a reserva da família';
  exception when raise_exception then null; end;
  perform operar_balcao(pid,'25','reter',dados);
  perform operar_balcao(pid,'25','reter',dados);
  assert (select saldo=0 and loja=0 and reservado=7 and reservado_loja=2 from saldo_central where sku=k);
  begin
    perform operar_balcao(gen_random_uuid(),'26','cancelar',jsonb_build_object('ref',pid,'semDebito','sim'));
    assert false,'outro operador';
  exception when raise_exception then null; end;
  dados:=jsonb_build_object('ref',pid,'conferido','sim','comprovante','CP00001');
  perform operar_balcao(evento,'25','confirmar',dados);
  perform operar_balcao(evento,'25','confirmar',dados);
  assert (select saldo=0 and loja=0 and reservado=6 and reservado_loja=1 from saldo_central where sku=k);
  assert (painel_balcao()->'vendas'->0->>'id')=pid::text;
  perform operar_ponto('cancelar',mae,'',false,pedido);
  assert (select saldo=6 and loja=1 and reservado=0 and reservado_loja=0 from saldo_central where sku=k);
  perform gerir_estoque(gen_random_uuid(),adm,'estornar_pdv',jsonb_build_object('ref',pid,'conferido','sim','motivo','reintegração'));
  assert (select saldo=7 and loja=2 from saldo_central where sku=k);
  perform gerir_estoque(remessa,adm,'enviar','{"sku":"calca:16","qtd":2,"prevista":"2027-01-10"}');
  assert (select saldo=5 and loja=2 and transito=2 from saldo_central where sku=k);
  begin
    perform operar_balcao(gen_random_uuid(),'25','receber',jsonb_build_object('ref',remessa,'qtd',1));
    assert false,'quantidade divergente';
  exception when raise_exception then null; end;
  perform operar_balcao(gen_random_uuid(),'25','receber',jsonb_build_object('ref',remessa,'qtd',2));
  assert (select saldo=7 and loja=4 and transito=0 from saldo_central where sku=k);
  perform gerir_estoque(ordem,adm,'produzir','{"sku":"calca:16","qtd":10,"prevista":"2027-01-10"}');
  assert (select saldo=7 from saldo_central where sku=k);
  perform gerir_estoque(gen_random_uuid(),adm,'receber_lote',jsonb_build_object('ref',ordem,'qtd',3,'conferido','sim'));
  assert (select saldo=10 and loja=4 from saldo_central where sku=k);
  assert (select entrada=3 and encerrado is null from interno.producao_peca where id=ordem);
  perform gerir_estoque(gen_random_uuid(),adm,'bloquear','{"sku":"calca:16","qtd":1,"local":"fora","motivo":"trocas"}');
  assert (select saldo=9 and loja=4 and bloqueado_fora=1 from saldo_central where sku=k);
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"calca:14","versao":0,"loja":1,"fora":0,"motivo":"piloto"}');
  perform gerir_estoque(gen_random_uuid(),adm,'troca','{"sku":"calca:16","novo":"calca:14","conferido":"sim","qtd":1,"local":"loja","motivo":"vestiu grande"}');
  assert (select saldo=10 and loja=5 from saldo_central where sku=k);
  assert (select saldo=0 and loja=0 from saldo_central where sku='calca:14');
  perform solicitar_separacao_loja(mae,'5511222222222',pedido||jsonb_build_object('venda',gen_random_uuid()));
  select versao into versao_antes from saldo_central where sku=k;
  perform gerir_estoque(gen_random_uuid(),adm,'contar',jsonb_build_object('sku',k,'versao',versao_antes,'loja',0,'fora',2,'motivo','faltando'));
  assert (select suspenso and reservado=6 from saldo_central where sku=k);
  begin
    perform operar_balcao(gen_random_uuid(),'25','reter','{"itens":[{"sku":"calca:16","qty":1,"preco":7180}]}');
    assert false,'posição suspensa';
  exception when raise_exception then null; end;
end $$;
rollback;
