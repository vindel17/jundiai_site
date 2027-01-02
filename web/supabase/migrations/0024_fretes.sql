-- venda_ponto já tem RLS e acesso exclusivo do servidor. Pedidos antigos ficam sem endereço.
alter table public.venda_ponto
  add column endereco_entrega jsonb,
  add column frete_pix_em timestamptz,
  add column frete_pix_por uuid,
  add constraint endereco_apenas_casa check (canal='casa' or endereco_entrega is null),
  add constraint confirmacao_pix check (
    (frete_pix_em is null and frete_pix_por is null) or
    (frete_pix_em is not null and frete_pix_por is not null and frete>0 and pago is not null)
  );

-- Uma transação para endereço, peças e pagamento. O argumento extra faz a reserva
-- domiciliar falhar em bancos desatualizados, em vez de perder o endereço.
alter function public.operar_ponto(text,uuid,text,boolean,jsonb) rename to operar_ponto_0023;
revoke all on function public.operar_ponto_0023(text,uuid,text,boolean,jsonb) from service_role;
create function public.operar_ponto(acao text, uid_atual uuid, fone text, gestor boolean,
  dados jsonb, p_endereco jsonb default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare venda_id uuid := (dados->>'venda')::uuid;
begin
  if acao='pedido' and dados->>'canal'='casa' then
    if coalesce(p_endereco->>'cep','') !~ '^[0-9]{8}$' or p_endereco->>'cep'='00000000'
       or coalesce(p_endereco->>'uf','') !~ '^[A-Z]{2}$'
       or exists(select from unnest(array['destinatario','logradouro','numero','bairro','cidade']) campo
                 where coalesce(trim(p_endereco->>campo),'')='') then
      raise exception 'Confira o endereço de entrega.';
    end if;
  elsif p_endereco is not null then
    raise exception 'Endereço permitido somente na entrega em casa.';
  end if;

  perform public.operar_ponto_0023(acao,uid_atual,fone,gestor,dados);
  if acao='pedido' and p_endereco is not null then
    update public.venda_ponto set endereco_entrega=p_endereco where id=venda_id;
  elsif acao='pagar' and exists(select from public.venda_ponto where id=venda_id and frete>0) then
    if dados->>'pixFrete' is distinct from 'sim' then
      raise exception 'Confira o Pix do frete no extrato antes de liberar.';
    end if;
    update public.venda_ponto set frete_pix_em=pago, frete_pix_por=uid_atual where id=venda_id;
  end if;
end $$;
revoke all on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.operar_ponto(text,uuid,text,boolean,jsonb,jsonb) to service_role;

-- Somente dados normalizados da calculadora. Não altera o valor cobrado da família.
create table public.frete_cotacao (
  id uuid primary key default gen_random_uuid(),
  venda uuid not null references public.venda_ponto,
  ambiente text not null check (ambiente in ('sandbox','producao')),
  origem text not null check (origem ~ '^[0-9]{8}$'),
  destino text not null check (destino ~ '^[0-9]{8}$'),
  pacote jsonb not null check (jsonb_typeof(pacote)='object'),
  seguro_centavos int not null check (seguro_centavos >= 0),
  opcoes jsonb not null check (jsonb_array_length(opcoes) between 1 and 6),
  criada timestamptz not null default clock_timestamp(),
  autor text not null,
  escolhida jsonb,
  escolhida_em timestamptz,
  escolhida_por text
);
create unique index frete_pendente on public.frete_cotacao(venda,ambiente) where escolhida is null;
create index frete_historico on public.frete_cotacao(venda,ambiente,escolhida_em desc);
alter table public.frete_cotacao enable row level security;
revoke all on public.frete_cotacao from public,anon,authenticated,service_role;
grant select on public.frete_cotacao to service_role;

create function public.registrar_cotacao(p_venda uuid,p_ambiente text,p_origem text,p_destino text,
  p_pacote jsonb,p_seguro int,p_opcoes jsonb,p_autor text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare codigo uuid;
begin
  perform from public.venda_ponto where id=p_venda and canal='casa' and estado='rota'
    and pago is not null and (endereco_entrega is null or endereco_entrega->>'cep'=p_destino)
    and p_seguro in (0,total-frete) for update;
  if not found then raise exception 'Confira o pagamento, o endereço e a situação da entrega.'; end if;
  delete from public.frete_cotacao where venda=p_venda and ambiente=p_ambiente and escolhida is null;
  insert into public.frete_cotacao(venda,ambiente,origem,destino,pacote,seguro_centavos,opcoes,autor)
    values(p_venda,p_ambiente,p_origem,p_destino,p_pacote,p_seguro,p_opcoes,p_autor) returning id into codigo;
  return codigo;
end $$;

create function public.escolher_frete(p_venda uuid,p_ambiente text,p_origem text,p_id uuid,p_servico int,p_autor text)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare destino_atual text;
begin
  select endereco_entrega->>'cep' into destino_atual from public.venda_ponto
    where id=p_venda and canal='casa' and estado='rota' and pago is not null for update;
  if not found then raise exception 'Este pedido não está disponível para envio.'; end if;
  update public.frete_cotacao c set
    escolhida=(select o from jsonb_array_elements(c.opcoes) o where (o->>'id')::int=p_servico),
    escolhida_em=clock_timestamp(), escolhida_por=p_autor
    where c.venda=p_venda and c.ambiente=p_ambiente and c.id=p_id and c.origem=p_origem
      and (destino_atual is null or c.destino=destino_atual) and c.escolhida is null
      and c.criada > clock_timestamp()-interval '15 minutes'
      and c.opcoes @> jsonb_build_array(jsonb_build_object('id',p_servico));
  if not found then raise exception 'Cotação vencida, substituída ou inválida. Consulte novamente.'; end if;
end $$;

revoke all on function public.registrar_cotacao(uuid,text,text,text,jsonb,int,jsonb,text),
  public.escolher_frete(uuid,text,text,uuid,int,text) from public,anon,authenticated;
grant execute on function public.registrar_cotacao(uuid,text,text,text,jsonb,int,jsonb,text),
  public.escolher_frete(uuid,text,text,uuid,int,text) to service_role;
