-- Banco de teste vazio após a migração 0023. Não envia mensagens.
begin;
do $$
declare
 uid_dono uuid := gen_random_uuid();
 mae uuid := gen_random_uuid();
 adm uuid := gen_random_uuid();
 local_id uuid;
 dados jsonb;
 pedido jsonb;
 v venda_ponto;
 troca troca_ponto;
 via_link boolean;
 tipo_doc text;
begin
 assert not has_function_privilege('authenticated','operar_ponto(text,uuid,text,boolean,jsonb,jsonb)','EXECUTE');
 assert not has_function_privilege('service_role','operar_ponto_0021(text,uuid,text,boolean,jsonb)','EXECUTE');
 perform operar_ponto('identificar',uid_dono,'5511',false,'{"nome":"Teste","cnpj":"11222333000181","razao":"Teste LTDA","responsavel":"Ana"}');
 select id into strict local_id from ponto where dono=uid_dono;
 dados:=jsonb_build_object('ponto',local_id);
 perform operar_ponto('local',uid_dono,'5511',false,dados||'{"endereco":"Rua Um","bairro":"Centro","cep":"13200000","horario":"seg a sex","diario":10,"capacidade":20}');
 begin
  perform operar_ponto('enviar',uid_dono,'5511',false,dados);
  assert false,'cadastro sem documentos';
 exception when raise_exception then null; end;
 foreach tipo_doc in array array['cnpj','fachada','espaco'] loop
  perform operar_ponto('documento',uid_dono,'5511',false,dados||jsonb_build_object('tipo',tipo_doc,'arquivo',tipo_doc));
 end loop;
 perform operar_ponto('enviar',uid_dono,'5511',false,dados);
 begin
  perform operar_ponto('decidir',uid_dono,'5511',false,dados||'{"decisao":"preparo"}');
  assert false,'autoaprovação';
 exception when raise_exception then null; end;
 perform operar_ponto('decidir',adm,'',true,dados||'{"decisao":"correcao","tipo":"espaco","motivo":"foto escura"}');
 begin
  perform operar_ponto('enviar',uid_dono,'5511',false,dados);
  assert false,'falta corrigir';
 exception when raise_exception then null; end;
 -- O reenvio deve ocorrer em instante posterior mesmo com relógio de milissegundos.
 perform pg_sleep(0.005);
 perform operar_ponto('documento',uid_dono,'5511',false,dados||'{"tipo":"espaco","arquivo":"novo","anterior":"espaco"}');
 perform operar_ponto('enviar',uid_dono,'5511',false,dados);
 perform operar_ponto('decidir',adm,'',true,dados||'{"decisao":"preparo"}');
 perform operar_ponto('repasse',uid_dono,'5511',false,dados||'{"titular":"Teste","pix":"teste"}');
 perform operar_ponto('preparar',adm,'',true,dados||'{"amostras":"grade"}');
 assert (select estado='preparo' from ponto where id=local_id);
 perform operar_ponto('publicar',uid_dono,'5511',false,dados);
 assert (select count(*)=0 from avisos_cadastro());
 perform operar_ponto('pausar',uid_dono,'5511',false,dados);
 begin
  perform operar_ponto('pedido',mae,'5522',false,dados);
  assert false,'pedido em pausa';
 exception when raise_exception then null; end;
 perform operar_ponto('retomar',uid_dono,'5511',false,dados);
 perform operar_ponto('atendente',uid_dono,'5511',false,dados||'{"nome":"Teste","telefone":"5533"}');

 perform operar_ponto('aviso',mae,'5522',false,'{"sku":"blusa:8","peca":"Blusa","tamanho":"8"}');
 assert (select count(*)=0 from obter_avisos_ponto());
 perform operar_ponto('estoque',adm,'',true,'{"sku":"blusa:8","quantidade":4,"anterior":0}');
 assert (select count(*)=1 from obter_avisos_ponto());
 assert (select count(*)=0 from obter_avisos_ponto());
 foreach via_link in array array[true,false] loop
  pedido:=dados||jsonb_build_object('venda',gen_random_uuid(),'indicada',via_link)||
   '{"aluno":"Ana","escola":"Teste","itens":[{"qty":2,"sku":"blusa:8"}],"total":22000}';
  perform operar_ponto('pedido',mae,'5522',false,pedido);
  begin
   perform operar_ponto('pagar',uid_dono,'5511',false,pedido||'{"quantidade":2}');
   assert false,'loja confirmou pagamento';
  exception when raise_exception then null; end;
  perform operar_ponto('pagar',adm,'',true,pedido||'{"quantidade":2}');
  select * into strict v from venda_ponto where id=(pedido->>'venda')::uuid;
  assert v.comissao=0 and cardinality(v.pacotes)=2;
  begin
   perform operar_ponto('entrada',mae,'5522',false,dados||jsonb_build_object('etiqueta',v.pacotes[1]));
   assert false,'entrada por terceiro';
  exception when raise_exception then null; end;
  perform operar_ponto('entrada',uid_dono,'5511',false,dados||jsonb_build_object('etiqueta',v.pacotes[1]));
  assert not exists(select from aviso_ponto where venda=v.id);
  begin
   perform operar_ponto('entrada',uid_dono,'5511',false,dados||jsonb_build_object('etiqueta',v.pacotes[1]));
   assert false,'QR repetido';
  exception when raise_exception then null; end;
  perform operar_ponto('entrada',adm,'5533',false,dados||jsonb_build_object('etiqueta',v.pacotes[2]));
  assert (select count(*)=1 from obter_avisos_ponto() where venda=v.id);
  begin
   perform operar_ponto('entregar',uid_dono,'5511',false,pedido||'{"codigo":"errado"}');
   assert false,'retirada sem código';
  exception when raise_exception then null; end;
  begin
   perform operar_ponto('entregar',uid_dono,'5511',false,dados||jsonb_build_object('venda',gen_random_uuid(),'codigo',v.retirada));
   assert false,'retirada do pedido errado';
  exception when raise_exception then null; end;
  perform operar_ponto('entregar',uid_dono,'5511',false,pedido||jsonb_build_object('codigo',v.retirada));
  assert (select comissao=case when via_link then 1100 else 800 end from venda_ponto where id=v.id);
 end loop;
 assert (select saldo=0 from saldo_central where sku='blusa:8');
 perform operar_ponto('trocar',mae,'5522',false,pedido||'{"descricao":"Tam. 10"}');
 select * into strict troca from troca_ponto where venda=v.id;
 perform operar_ponto('sair',uid_dono,'5511',false,dados);
 assert (select estado='saida' from ponto where id=local_id);
 begin
  perform operar_ponto('encerrar',adm,'',true,dados);
  assert false,'encerramento pendente';
 exception when raise_exception then null; end;
 perform operar_ponto('coleta',uid_dono,'5511',false,dados);
 assert (select coleta from ponto where id=local_id);
 perform operar_ponto('revogar',uid_dono,'5511',false,dados||'{"telefone":"5533"}');
 begin
  perform operar_ponto('receberTroca',adm,'5533',false,pedido||jsonb_build_object('codigo',troca.codigo));
  assert false,'atendente revogado';
 exception when raise_exception then null; end;
 perform operar_ponto('receberTroca',uid_dono,'5511',false,pedido||jsonb_build_object('codigo',troca.codigo));
 perform operar_ponto('concluir',adm,'',true,pedido);
 perform operar_ponto('encerrar',adm,'',true,dados);
 assert (select estado='inativo' from ponto where id=local_id);
 perform operar_ponto('reabrir',uid_dono,'5511',false,dados);
 perform operar_ponto('sair',uid_dono,'5511',false,dados);
 assert (select estado='inativo' from ponto where id=local_id);
 perform operar_ponto('reabrir',uid_dono,'5511',false,dados);
 perform operar_ponto('enviar',uid_dono,'5511',false,dados);
 perform operar_ponto('decidir',adm,'',true,dados||'{"decisao":"preparo"}');
 perform operar_ponto('repasse',uid_dono,'5511',false,dados||'{"titular":"Teste","pix":"teste"}');
 perform operar_ponto('preparar',adm,'',true,dados||'{"amostras":"grade"}');
 assert (select estado='preparo' from ponto where id=local_id);
 perform operar_ponto('publicar',uid_dono,'5511',false,dados);
 perform operar_ponto('estoque',adm,'',true,'{"sku":"blusa:8","quantidade":2,"anterior":0}');
 pedido:=pedido||jsonb_build_object('venda',gen_random_uuid());
 perform operar_ponto('pedido',mae,'5522',false,pedido);
 begin
  perform operar_ponto('pedido',mae,'5522',false,pedido||jsonb_build_object('venda',gen_random_uuid()));
  assert false,'segunda reserva acima do saldo';
 exception when raise_exception then null; end;
 perform operar_ponto('pagar',adm,'',true,pedido||'{"quantidade":1}');
 assert (select saldo=0 and reservado=0 from saldo_central where sku='blusa:8');
 perform operar_ponto('sair',uid_dono,'5511',false,dados);
 assert (select estado='saida' from ponto where id=local_id);
end $$;
rollback;
