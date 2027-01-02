-- Somente em banco isolado. Usa peças fictícias, sem envio externo.
begin;
set local role service_role;
do $$
declare
 mae uuid:=gen_random_uuid(); adm uuid:=gen_random_uuid();
 d jsonb; v venda_ponto;
 destino jsonb:='{"cep":"13200000","destinatario":"Teste","logradouro":"Rua Teste","numero":"1","bairro":"Centro","cidade":"Jundiaí","uf":"SP"}';
begin
 assert not has_function_privilege('authenticated','public.expirar_estoque()','execute');
 assert not has_function_privilege('service_role','public.operar_ponto_0022(text,uuid,text,boolean,jsonb)','execute');
 perform operar_ponto('estoque',adm,'',true,'{"sku":"teste:1","anterior":0,"quantidade":1}');
 perform operar_ponto('abrir_estoque',adm,'',true,'{}');
 d:=jsonb_build_object('venda',gen_random_uuid(),'canal','casa','escola','EMEB','aluno','Teste','total',4083)
   ||'{"itens":[{"sku":"teste:1","qty":1}]}';
 begin
  perform operar_ponto('pedido',mae,'111',false,d||'{"itens":[{"sku":"teste:1","qty":1},{"sku":"teste:2","qty":1}]}',destino);
  assert false;
 exception when raise_exception then null; end;
 assert (select saldo=1 and reservado=0 from saldo_central where sku='teste:1');
 perform operar_ponto('pedido',mae,'111',false,d,destino);
 select * into strict v from venda_ponto where id=(d->>'venda')::uuid;
 assert v.expira_em-v.criado=interval '30 minutes';
 assert (select saldo=0 and reservado=1 from saldo_central where sku='teste:1');
 begin
  perform operar_ponto('estoque',adm,'',true,'{"sku":"teste:1","anterior":1,"quantidade":0}');
  assert false;
 exception when raise_exception then null; end;
 begin
  perform operar_ponto('cancelar',adm,'111',false,d);
  assert false;
 exception when raise_exception then null; end;
 perform operar_ponto('cancelar',mae,'111',false,d);
 assert (select saldo=1 and reservado=0 from saldo_central where sku='teste:1');
 d:=d||jsonb_build_object('venda',gen_random_uuid(),'canal','loja');
 perform operar_ponto('pedido',mae,'111',false,d);
 update venda_ponto set expira_em=now()-interval '1 minute' where id=(d->>'venda')::uuid;
 begin
  perform operar_ponto('pagar',adm,'',true,d||'{"quantidade":1}');
  assert false;
 exception when raise_exception then null; end;
 perform expirar_estoque();
 perform expirar_estoque();
 assert (select saldo=1 and reservado=0 from saldo_central where sku='teste:1');
 assert (select estado='cancelado' and expirou_em is not null from venda_ponto where id=(d->>'venda')::uuid);
 d:=d||jsonb_build_object('venda',gen_random_uuid());
 perform operar_ponto('pedido',mae,'111',false,d);
 perform operar_ponto('conferir',adm,'',true,d);
 update venda_ponto set expira_em=now()-interval '1 minute' where id=(d->>'venda')::uuid;
 perform expirar_estoque();
 begin
  perform operar_ponto('cancelar',mae,'111',false,d);
  assert false;
 exception when raise_exception then null; end;
 assert (select saldo=0 and reservado=1 from saldo_central where sku='teste:1');
 perform operar_ponto('pagar',adm,'',true,d||'{"quantidade":1}');
 begin
  perform operar_ponto('pagar',adm,'',true,d||'{"quantidade":1}');
  assert false;
 exception when raise_exception then null; end;
 perform operar_ponto('finalizar_direto',adm,'',true,d);
 assert (select saldo=0 and reservado=0 from saldo_central where sku='teste:1');
 assert (select comissao=0 and estado='entregue' from venda_ponto where id=(d->>'venda')::uuid);
end $$;
rollback;
