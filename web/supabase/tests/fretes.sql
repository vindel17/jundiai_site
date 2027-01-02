-- Em banco isolado, após 0021 a 0024.
begin;
set local role service_role;
do $$
declare
 familia uuid:=gen_random_uuid(); adm uuid:=gen_random_uuid(); venda_id uuid:=gen_random_uuid();
 destino jsonb:='{"cep":"13200000","destinatario":"Teste","logradouro":"Rua Teste","numero":"1","bairro":"Centro","cidade":"Jundiaí","uf":"SP"}';
 d jsonb:=jsonb_build_object('venda',venda_id,'canal','casa','escola','EMEB','aluno','Teste','total',5083,'frete',1000)
   ||'{"itens":[{"sku":"teste:8","qty":1}],"quantidade":1}';
 opcoes_teste jsonb:='[{"id":2,"nome":"SEDEX","centavos":900,"dias":1}]';
 caixa jsonb:='{"peso":2,"altura":12,"largura":25,"comprimento":35}';
 cotacao uuid; nova uuid;
begin
 assert not has_function_privilege('service_role','operar_ponto_0023(text,uuid,text,boolean,jsonb)','execute');
 assert not has_function_privilege('authenticated','escolher_frete(uuid,text,text,uuid,int,text)','execute');
 assert not has_function_privilege('anon','registrar_cotacao(uuid,text,text,text,jsonb,int,jsonb,text)','execute');
 assert not has_table_privilege('authenticated','frete_cotacao','select');
 assert not has_table_privilege('anon','venda_ponto','select');
 perform operar_ponto('estoque',adm,'',true,'{"sku":"teste:8","anterior":0,"quantidade":1}');
 perform operar_ponto('abrir_estoque',adm,'',true,'{}');
 begin
   perform operar_ponto('pedido',familia,'111',false,d);
   assert false;
 exception when raise_exception then null; end;
 begin
   perform operar_ponto('pedido',familia,'111',false,d||'{"canal":"loja"}',destino);
   assert false;
 exception when raise_exception then null; end;
 assert (select saldo=1 and reservado=0 from saldo_central where sku='teste:8');
 perform operar_ponto('pedido',familia,'111',false,d,destino);
 perform operar_ponto('conferir',adm,'',true,d);
 begin
   perform operar_ponto('pagar',adm,'',true,d);
   assert false;
 exception when raise_exception then null; end;
 assert (select estado='pagamento' and pago is null and endereco_entrega=destino from venda_ponto where id=venda_id);
 assert (select reservado=1 from saldo_central where sku='teste:8');
 begin
   perform registrar_cotacao(venda_id,'sandbox','13212210','13200000',caixa,0,opcoes_teste,'adm');
   assert false;
 exception when raise_exception then null; end;
 perform operar_ponto('pagar',adm,'',true,d||'{"pixFrete":"sim"}');
 assert (select estado='rota' and frete_pix_em=pago and frete_pix_por=adm from venda_ponto where id=venda_id);
 begin
   perform registrar_cotacao(venda_id,'sandbox','13212210','99999999',caixa,0,opcoes_teste,'adm');
   assert false;
 exception when raise_exception then null; end;
 cotacao:=registrar_cotacao(venda_id,'sandbox','13212210','13200000',caixa,4083,opcoes_teste,'adm');
 nova:=registrar_cotacao(venda_id,'sandbox','13212210','13200000',caixa,0,opcoes_teste,'adm');
 begin
   perform escolher_frete(venda_id,'sandbox','13212210',cotacao,2,'adm');
   assert false;
 exception when raise_exception then null; end;
 begin
   perform escolher_frete(venda_id,'producao','13212210',nova,2,'adm');
   assert false;
 exception when raise_exception then null; end;
 begin
   perform escolher_frete(venda_id,'sandbox','13212210',nova,1,'adm');
   assert false;
 exception when raise_exception then null; end;
 perform escolher_frete(venda_id,'sandbox','13212210',nova,2,'adm');
 assert (select escolhida=opcoes_teste->0 from frete_cotacao where id=nova);
 assert (select frete=1000 and total=5083 from venda_ponto where id=venda_id);
 begin
   perform escolher_frete(venda_id,'sandbox','13212210',nova,2,'adm');
   assert false;
 exception when raise_exception then null; end;
 perform registrar_cotacao(venda_id,'sandbox','13212210','13200000',caixa,0,opcoes_teste,'adm');
end $$;

reset role;
update frete_cotacao set criada=clock_timestamp()-interval '16 minutes' where escolhida is null;
set local role service_role;
do $$
declare c frete_cotacao;
begin
 select * into strict c from frete_cotacao where escolhida is null;
 begin
   perform escolher_frete(c.venda,c.ambiente,c.origem,c.id,2,'adm');
   assert false;
 exception when raise_exception then null; end;
end $$;
rollback;
