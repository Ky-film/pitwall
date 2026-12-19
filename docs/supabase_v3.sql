-- AI 허브 0.6.0 — 온라인 저장소(Supabase)에 넣는 것 전부 (2026-12-11, 마이그레이션 usage_spaces_v3 · usage_spaces_short_code · usage_short_code_letter_digits)
-- 기본 저장소: 프로젝트 'claude-usage'(ref jpseslzbbblomhtmjpty, 서울). 자기 저장소를 쓰려는 사람은 새 Supabase 프로젝트의
-- SQL 편집기에 이 파일을 통째로 붙여 넣고, AI 허브 설정 → 고급에 그 프로젝트 주소와 공개(anon/publishable) 키를 넣으면 된다.
--
-- 짜임: 설치(PC 앱)마다 '칸(space)' 하나. 칸은 쓰기 열쇠·읽기 열쇠·짧은 연결 코드(알파벳1+숫자12)의 sha256만 가진다.
--   register_space(쓰기, 읽기)       앱이 처음 보내기를 켤 때 칸 등록
--   set_short_code(쓰기, 코드)        짧은 코드 정하기(겹치면 false → 앱이 새로 뽑음)
--   push_usage_v3(쓰기, 판, PC이름)   올리기 — 칸마다 PC 12대, 200KB까지
--   get_usage(읽기|쓰기|짧은 코드)    그 칸의 판들만 돌려줌(웹앱·아이폰 위젯)
-- 기본 저장소에만 있는 것: 0.5.x의 private.tokens·private.boards(옛 표, 지우지 않음), push_usage_v2(옛 앱이 같은 칸에 쓰게 감싼 것).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.spaces (
  id uuid primary key default gen_random_uuid(),
  write_hash text not null unique,
  read_hash text not null unique,
  short_hash text unique,
  legacy boolean not null default false,
  created_at timestamptz not null default now(),
  last_push_at timestamptz
);
create table if not exists private.space_boards (
  space_id uuid not null references private.spaces(id),
  source text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (space_id, source)
);
alter table private.spaces enable row level security;
alter table private.space_boards enable row level security;

create or replace function public.register_space(p_write text, p_read text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  wh text := encode(pg_catalog.sha256(convert_to(coalesce(p_write, ''), 'UTF8')), 'hex');
  rh text := encode(pg_catalog.sha256(convert_to(coalesce(p_read, ''), 'UTF8')), 'hex');
begin
  if length(coalesce(p_write, '')) < 32 or length(coalesce(p_read, '')) < 32 or p_write = p_read then
    raise exception 'bad keys';
  end if;
  if exists (select 1 from private.spaces where write_hash = wh and read_hash = rh) then
    return true;
  end if;
  if (select count(*) from private.spaces) >= 5000 then
    raise exception 'full';
  end if;
  insert into private.spaces (write_hash, read_hash) values (wh, rh);
  return true;
end; $$;

create or replace function public.set_short_code(p_write text, p_short text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  code text := upper(regexp_replace(coalesce(p_short, ''), '[^A-Za-z0-9]', '', 'g'));
  sh text;
  sid uuid;
begin
  if code !~ '^[A-Z][0-9]{12}$' then raise exception 'bad code'; end if;
  select id into sid from private.spaces
   where write_hash = encode(pg_catalog.sha256(convert_to(coalesce(p_write, ''), 'UTF8')), 'hex');
  if sid is null then raise exception 'forbidden' using errcode = '42501'; end if;
  sh := encode(pg_catalog.sha256(convert_to(code, 'UTF8')), 'hex');
  if exists (select 1 from private.spaces where short_hash = sh and id <> sid) then
    return false;
  end if;
  update private.spaces set short_hash = sh where id = sid;
  return true;
end; $$;

create or replace function public.push_usage_v3(p_write text, p_payload jsonb, p_source text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  t timestamptz;
  src text := coalesce(nullif(left(trim(p_source), 64), ''), 'main');
begin
  select id into sid from private.spaces
   where write_hash = encode(pg_catalog.sha256(convert_to(coalesce(p_write, ''), 'UTF8')), 'hex');
  if sid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if octet_length(p_payload::text) > 200000 then
    raise exception 'payload too large';
  end if;
  if not exists (select 1 from private.space_boards where space_id = sid and source = src)
     and (select count(*) from private.space_boards where space_id = sid) >= 12 then
    raise exception 'too many sources';
  end if;
  insert into private.space_boards (space_id, source, payload, updated_at) values (sid, src, p_payload, now())
  on conflict (space_id, source) do update set payload = excluded.payload, updated_at = excluded.updated_at
  returning updated_at into t;
  update private.spaces set last_push_at = t where id = sid;
  return t;
end; $$;

create or replace function public.get_usage(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  h text := encode(pg_catalog.sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  code text := upper(regexp_replace(coalesce(p_token, ''), '[^A-Za-z0-9]', '', 'g'));
  hs text;
  sid uuid;
  latest record;
  all_boards jsonb;
begin
  select id into sid from private.spaces where read_hash = h or write_hash = h limit 1;
  if sid is null and code ~ '^[A-Z][0-9]{12}$' then
    hs := encode(pg_catalog.sha256(convert_to(code, 'UTF8')), 'hex');
    select id into sid from private.spaces where short_hash = hs limit 1;
  end if;
  if sid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select b.updated_at, b.payload into latest from private.space_boards b where b.space_id = sid order by b.updated_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('source', b.source, 'updated_at', b.updated_at, 'payload', b.payload)
                            order by b.updated_at desc), '[]'::jsonb)
    into all_boards from private.space_boards b where b.space_id = sid;
  return jsonb_build_object('updated_at', latest.updated_at, 'payload', latest.payload, 'boards', all_boards);
end; $$;

revoke all on function public.register_space(text, text) from public, authenticated;
revoke all on function public.set_short_code(text, text) from public, authenticated;
revoke all on function public.push_usage_v3(text, jsonb, text) from public, authenticated;
revoke all on function public.get_usage(text) from public, authenticated;
grant execute on function public.register_space(text, text) to anon;
grant execute on function public.set_short_code(text, text) to anon;
grant execute on function public.push_usage_v3(text, jsonb, text) to anon;
grant execute on function public.get_usage(text) to anon;
