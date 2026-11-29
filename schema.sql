-- =====================================================================
-- Redação para Todos — esquema do banco (Supabase / PostgreSQL)
-- Rode inteiro no SQL Editor de um projeto novo. Depois rode seed.sql.
-- A segurança está nas políticas RLS: a chave anon do front-end é pública.
-- =====================================================================
create extension if not exists pgcrypto;
create type papel as enum ('aluno','corretor','coordenador','admin');

create table escolas (id uuid primary key default gen_random_uuid(), nome text not null, cidade text, uf char(2));
create table perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text, papel papel not null default 'aluno', ativo boolean not null default true,
  escola text, serie text, cidade text, uf char(2), ano_prova text,
  escola_id uuid references escolas(id), consentimento_em timestamptz,
  criado_em timestamptz not null default now());
create table convites (
  email text primary key check (email = lower(email)), papel papel not null default 'corretor',
  escola_id uuid references escolas(id), ativo boolean not null default true, criado_em timestamptz not null default now());
create table temas (id uuid primary key default gen_random_uuid(), titulo text not null, motivadores text,
  semana date not null default current_date, publicado boolean not null default false);
create table redacoes (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references perfis(id) on delete cascade,
  tema_id uuid references temas(id), texto text, imagem_path text, linhas int,
  status text not null default 'na_fila' check (status in ('na_fila','em_correcao','devolvida')),
  corretor_id uuid references perfis(id), enviada_em timestamptz not null default now(), atribuida_em timestamptz,
  check (texto is not null or imagem_path is not null));
create table correcoes (
  id uuid primary key default gen_random_uuid(),
  redacao_id uuid not null references redacoes(id) on delete cascade,
  corretor_id uuid not null references perfis(id), corretor_nome text,
  c1 int not null check (c1 in (0,40,80,120,160,200)), c2 int not null check (c2 in (0,40,80,120,160,200)),
  c3 int not null check (c3 in (0,40,80,120,160,200)), c4 int not null check (c4 in (0,40,80,120,160,200)),
  c5 int not null check (c5 in (0,40,80,120,160,200)),
  total int generated always as (c1+c2+c3+c4+c5) stored,
  comentario text, zero_motivo text,
  tipo text not null default 'principal' check (tipo in ('principal','calibracao')),
  devolvida_em timestamptz not null default now(), unique (redacao_id, tipo, corretor_id));
create table postagens (id uuid primary key default gen_random_uuid(), autor_id uuid not null references perfis(id),
  autor_nome text, categoria text not null, titulo text not null, corpo text not null,
  publicada boolean not null default false, criada_em timestamptz not null default now());
create table turmas (id uuid primary key default gen_random_uuid(), nome text not null,
  corretor_id uuid not null references perfis(id), corretor_nome text,
  codigo text not null unique default substr(md5(gen_random_uuid()::text),1,6), escola_id uuid references escolas(id));
create table matriculas (turma_id uuid references turmas(id) on delete cascade, aluno_id uuid references perfis(id) on delete cascade, primary key (turma_id, aluno_id));
create table aulas (id uuid primary key default gen_random_uuid(), turma_id uuid not null references turmas(id) on delete cascade,
  titulo text not null, inicio timestamptz not null, link text not null check (link ~ '^https://meet\.google\.com/'));
create table auditoria (id bigserial primary key, quem uuid, acao text, detalhe jsonb, em timestamptz not null default now());

-- ---------- funções e gatilhos ----------
create function meu_papel() returns papel language sql stable security definer set search_path=public as
$$ select papel from perfis where id = auth.uid() and ativo $$;

-- Todo novo usuário vira aluno, exceto quem tem convite ativo (papel vem do convite).
create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare v_papel papel := 'aluno'; v_escola uuid;
begin
  select papel, escola_id into v_papel, v_escola from convites where email = lower(new.email) and ativo;
  if not found then v_papel := 'aluno'; v_escola := null; end if;
  insert into perfis(id,nome,papel,escola_id)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), v_papel, v_escola);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function t_redacao_antes() returns trigger language plpgsql as $$
begin
  if new.texto is not null then new.linhas := ceil(length(new.texto)/75.0); end if;
  if exists (select 1 from redacoes where aluno_id = new.aluno_id and enviada_em > now() - interval '7 days') then
    raise exception 'Limite de uma redação por semana. Tente novamente em alguns dias.';
  end if;
  new.status := 'na_fila'; new.corretor_id := null; return new;
end $$;
create trigger redacao_antes before insert on redacoes for each row execute function t_redacao_antes();

create function t_correcao_antes() returns trigger language plpgsql security definer set search_path=public as $$
begin
  select nome into new.corretor_nome from perfis where id = new.corretor_id;
  if new.zero_motivo is not null and (new.c1+new.c2+new.c3+new.c4+new.c5) > 0 then
    raise exception 'Situação de nota zero exige zero em todas as competências'; end if;
  return new;
end $$;
create trigger correcao_antes before insert on correcoes for each row execute function t_correcao_antes();

create function t_correcao_depois() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.tipo = 'principal' then update redacoes set status = 'devolvida' where id = new.redacao_id; end if;
  insert into auditoria(quem,acao,detalhe) values (new.corretor_id,'correcao',jsonb_build_object('redacao',new.redacao_id,'total',new.total));
  return new;
end $$;
create trigger correcao_depois after insert on correcoes for each row execute function t_correcao_depois();

create function t_autor_nome() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_table_name = 'postagens' then select nome into new.autor_nome from perfis where id = new.autor_id;
  else select nome into new.corretor_nome from perfis where id = new.corretor_id; end if;
  return new;
end $$;
create trigger post_nome before insert on postagens for each row execute function t_autor_nome();
create trigger turma_nome before insert on turmas for each row execute function t_autor_nome();

-- ---------- RPCs (únicas portas para ações sensíveis) ----------
create function pegar_redacoes(qtd int default 3) returns int language plpgsql security definer set search_path=public as $$
declare n int; abertas int;
begin
  if meu_papel() is distinct from 'corretor' then raise exception 'Apenas corretores'; end if;
  select count(*) into abertas from redacoes where corretor_id = auth.uid() and status = 'em_correcao';
  if abertas >= 10 then raise exception 'Você já tem 10 redações em aberto. Devolva algumas antes.'; end if;
  with c as (select id from redacoes where status = 'na_fila' and corretor_id is null and aluno_id <> auth.uid()
             order by enviada_em limit least(qtd, 10 - abertas) for update skip locked)
  update redacoes r set corretor_id = auth.uid(), status = 'em_correcao', atribuida_em = now() from c where r.id = c.id;
  get diagnostics n = row_count; return n;
end $$;

create function entrar_turma(p_codigo text) returns void language plpgsql security definer set search_path=public as $$
declare t uuid;
begin
  select id into t from turmas where codigo = lower(trim(p_codigo));
  if t is null then raise exception 'Código de turma não encontrado'; end if;
  insert into matriculas(turma_id, aluno_id) values (t, auth.uid()) on conflict do nothing;
end $$;

create function definir_convite(p_email text, p_papel papel, p_ativo boolean default true) returns void
language plpgsql security definer set search_path=public as $$
begin
  if meu_papel() is distinct from 'admin' then raise exception 'Apenas administradores'; end if;
  insert into convites(email,papel,ativo) values (lower(p_email), p_papel, p_ativo)
  on conflict (email) do update set papel = excluded.papel, ativo = excluded.ativo;
  update perfis set papel = case when p_ativo then p_papel else 'aluno' end
  where id in (select id from auth.users where lower(email) = lower(p_email)) and papel <> 'admin';
  insert into auditoria(quem,acao,detalhe) values (auth.uid(),'convite',jsonb_build_object('email',p_email,'ativo',p_ativo));
end $$;

-- Redações paradas há mais de 7 dias voltam para a fila (chame por pg_cron ou pelo admin).
create function reatribuir_paradas() returns int language plpgsql security definer set search_path=public as $$
declare n int;
begin
  if auth.uid() is not null and meu_papel() is distinct from 'admin' then raise exception 'Apenas administradores'; end if;
  update redacoes set corretor_id = null, status = 'na_fila', atribuida_em = null
  where status = 'em_correcao' and atribuida_em < now() - interval '7 days';
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function pegar_redacoes(int), entrar_turma(text), definir_convite(text,papel,boolean), reatribuir_paradas() from public, anon;
grant execute on function pegar_redacoes(int), entrar_turma(text), definir_convite(text,papel,boolean), reatribuir_paradas() to authenticated;

-- ---------- permissões e RLS ----------
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on perfis from authenticated;
grant update (nome, escola, serie, cidade, uf, ano_prova, consentimento_em) on perfis to authenticated;  -- ninguém muda o próprio papel
revoke update, delete on redacoes, correcoes, matriculas, convites, auditoria from authenticated;
revoke insert on matriculas, convites, auditoria from authenticated;
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t); end loop; end $$;

create policy perfis_ver on perfis for select to authenticated using (
  id = auth.uid() or meu_papel() = 'admin'
  or exists (select 1 from redacoes r where r.aluno_id = perfis.id and r.corretor_id = auth.uid()));
create policy perfis_editar on perfis for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy escolas_ver on escolas for select to authenticated using (true);
create policy convites_ver on convites for select to authenticated using (meu_papel() = 'admin');
create policy temas_ver on temas for select to authenticated using (publicado or meu_papel() = 'admin');
create policy temas_admin on temas for all to authenticated using (meu_papel() = 'admin') with check (meu_papel() = 'admin');
create policy redacoes_ver on redacoes for select to authenticated using (aluno_id = auth.uid() or corretor_id = auth.uid() or meu_papel() = 'admin');
create policy redacoes_enviar on redacoes for insert to authenticated with check (aluno_id = auth.uid() and meu_papel() = 'aluno');
create policy correcoes_ver on correcoes for select to authenticated using (
  corretor_id = auth.uid() or meu_papel() = 'admin'
  or exists (select 1 from redacoes r where r.id = correcoes.redacao_id and r.aluno_id = auth.uid()));
create policy correcoes_criar on correcoes for insert to authenticated with check (
  corretor_id = auth.uid() and tipo = 'principal'
  and exists (select 1 from redacoes r where r.id = redacao_id and r.corretor_id = auth.uid() and r.status = 'em_correcao'));
create policy posts_ver on postagens for select to authenticated using (publicada or autor_id = auth.uid() or meu_papel() = 'admin');
create policy posts_criar on postagens for insert to authenticated with check (
  autor_id = auth.uid() and publicada = false and meu_papel() in ('corretor','admin'));
create policy posts_moderar on postagens for update to authenticated using (meu_papel() = 'admin') with check (meu_papel() = 'admin');
create policy turmas_ver on turmas for select to authenticated using (
  corretor_id = auth.uid() or meu_papel() = 'admin'
  or exists (select 1 from matriculas m where m.turma_id = turmas.id and m.aluno_id = auth.uid()));
create policy turmas_criar on turmas for insert to authenticated with check (corretor_id = auth.uid() and meu_papel() = 'corretor');
create policy matriculas_ver on matriculas for select to authenticated using (aluno_id = auth.uid());
create policy aulas_ver on aulas for select to authenticated using (exists (select 1 from turmas t where t.id = aulas.turma_id));
create policy aulas_criar on aulas for insert to authenticated with check (exists (select 1 from turmas t where t.id = turma_id and t.corretor_id = auth.uid()));
create policy auditoria_ver on auditoria for select to authenticated using (meu_papel() = 'admin');

-- ---------- fotos das redações (bucket privado) ----------
insert into storage.buckets (id, name, public) values ('redacoes','redacoes', false) on conflict do nothing;
create policy foto_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'redacoes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy foto_ver on storage.objects for select to authenticated using (bucket_id = 'redacoes' and (
  (storage.foldername(name))[1] = auth.uid()::text
  or exists (select 1 from public.redacoes r where r.imagem_path = name and r.corretor_id = auth.uid())));
