begin;
do $$
declare
  adm uuid:=gen_random_uuid(); hoje date:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
  f uuid; pessoas uuid[]:='{}'; filas uuid[]:='{}'; of1 uuid; av uuid; nova uuid;
  sku1 text:='blusa:8'; inicial jsonb:='{"sku":"blusa:8","qtd":1,"aceito":"sim","parcial":false}';
  entrega jsonb; limite timestamptz; r record;
begin
  assert not has_function_privilege('anon','public.minhas_esperas(uuid)','EXECUTE');
  assert not has_function_privilege('authenticated','public.operar_fila_peca(uuid,text,text,jsonb)','EXECUTE');
  assert interno.minutos_abertos(now(),120) is null;
  perform configurar_reposicao(adm,gen_random_uuid(),jsonb_build_object('de',hoje,'ate',hoje+8,
    'abre','09:00','fecha','17:00','dias','["1","2","3","4","5","6","7"]'::jsonb));
  assert interno.minutos_abertos((hoje+time '16:30') at time zone 'America/Sao_Paulo',120)=
    ((hoje+1)+time '10:30') at time zone 'America/Sao_Paulo';
  perform configurar_reposicao(adm,gen_random_uuid(),'{"ativa":true}');
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"blusa:8","loja":0,"fora":0,"versao":0,"motivo":"piloto"}');
  update config_estoque set ativo=true,limite_loja=4;
  for i in 1..10 loop
    pessoas[i]:=gen_random_uuid();
    f:=operar_fila_peca(pessoas[i],'5511'||i,'entrar',inicial);
    assert f=operar_fila_peca(pessoas[i],'5511'||i,'entrar',inicial);
    filas[i]:=f;
    update interno.fila_peca set entrou=now()+i*interval '1 second' where id=f;
  end loop;
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"blusa:8","loja":2,"fora":2,"versao":1,"motivo":"entrada"}');
  assert (select count(*)=4 from interno.oferta_peca where estado='oferta');
  assert (select count(*)=0 from interno.fila_peca where id=any(filas[5:10]) and estado='oferta');
  assert (select saldo=0 and reservado=4 and loja=0 and reservado_loja=2 from saldo_central where sku=sku1);
  assert not separacao_loja_disponivel();
  assert (select count(*)=4 from avisos_de_reposicao());
  assert (select count(*)=0 from avisos_de_reposicao());
  of1:=(minhas_esperas(pessoas[1])->0->>'oferta')::uuid;
  assert minhas_esperas(adm)='[]'::jsonb;
  entrega:=jsonb_build_object('fila',filas[1],'oferta',of1,'aluno','Teste','escola','Escola teste',
    'item','{"sku":"blusa:8","nome":"Blusa","tamanho":"8","qty":1,"preco":9715}'::jsonb);
  begin
    perform operar_fila_peca(pessoas[2],'55112','aceitar',entrega);
    assert false,'aceitou oferta de outra família';
  exception when raise_exception then null; end;
  perform retorno_aviso_estoque('oferta',of1,'delivered');
  assert operar_fila_peca(pessoas[1],'55111','aceitar',entrega)=of1;
  assert operar_fila_peca(pessoas[1],'55111','aceitar',entrega)=of1;
  assert (select count(*)=1 from venda_ponto where id=of1 and pagar_na_retirada and prazo_ativo);
  assert (select saldo=0 and reservado=4 from saldo_central where sku=sku1);
  perform operar_fila_peca(pessoas[2],'55112','sair',jsonb_build_object('fila',filas[2]));
  assert (select estado='oferta' from interno.fila_peca where id=filas[5]);
  select id into av from interno.oferta_peca where fila=filas[3];
  perform retorno_aviso_estoque('oferta',av,'failed');
  update interno.oferta_peca set ate=now()-interval '1 minute' where id=av;
  perform atualizar_reposicao();
  assert (select estado='pausa' from interno.fila_peca where id=filas[3]);
  assert (select estado='oferta' from interno.fila_peca where id=filas[6]);
  assert (select count(*)=3 from interno.oferta_peca where estado='oferta');
  update venda_ponto set etapa='pronto',separado_em=now(),posicao='B12' where id=of1;
  insert into aviso_ponto(telefone,venda,sacola,parametros) values('55111',of1,true,'{}') returning id into av;
  perform retorno_aviso_estoque('sacola',av,'sent');
  perform retorno_aviso_estoque('sacola',av,'failed');
  assert (select guardar_ate is null from venda_ponto where id=of1);
  perform retorno_aviso_estoque('sacola',av,'delivered');
  perform retorno_aviso_estoque('sacola',av,'read');
  select guardar_ate into limite from venda_ponto where id=of1;
  assert limite=interno.fim_proximo_dia(clock_timestamp());
  update config_estoque set limite_loja=5;
  perform operar_fila_peca(pessoas[1],'55111','prorrogar',jsonb_build_object('venda',of1));
  assert (select guardar_ate>limite from venda_ponto where id=of1);
  begin
    perform operar_fila_peca(pessoas[1],'55111','prorrogar',jsonb_build_object('venda',of1));
    assert false,'segunda extensão';
  exception when raise_exception then null; end;
  update venda_ponto set guardar_ate=now()-interval '1 minute' where id=of1;
  perform atualizar_reposicao();
  assert (select cancelamento_em is not null and posicao='B12' from venda_ponto where id=of1);
  assert (select saldo=0 and reservado=4 from saldo_central where sku=sku1);
  perform operar_ponto('cancelar',adm,'',true,jsonb_build_object('venda',of1,'etapa','pronto','devolvido','sim'));
  assert (select saldo=0 and reservado=4 from saldo_central where sku=sku1);
  assert (select estado='oferta' from interno.fila_peca where id=filas[7]);

  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"calca:8","loja":1,"fora":0,"versao":0,"motivo":"piloto"}');
  f:=operar_fila_peca(pessoas[8],'55118','entrar','{"sku":"calca:8","qtd":2,"aceito":"sim","parcial":false}');
  assert (select estado='espera' from interno.fila_peca where id=f);
  f:=operar_fila_peca(pessoas[9],'55119','entrar','{"sku":"calca:8","qtd":2,"aceito":"sim","parcial":true}');
  assert (select qtd=1 and da_loja=1 from interno.oferta_peca where fila=f);
  assert (select saldo=0 and reservado=1 from saldo_central where sku='calca:8');
  -- Um excedente livre não vira 15 avisos genéricos.
  for i in 1..5 loop
    perform operar_ponto('aviso',pessoas[i],'5511'||i,false,'{"sku":"bermuda:8","peca":"Bermuda","tamanho":"8"}');
  end loop;
  perform gerir_estoque(gen_random_uuid(),adm,'contar','{"sku":"bermuda:8","loja":0,"fora":1,"versao":0,"motivo":"piloto"}');
  assert (select count(*)=1 from obter_avisos_ponto() where sku='bermuda:8');
  assert (select count(*)=0 from obter_avisos_ponto() where sku='bermuda:8');
end $$;
rollback;
