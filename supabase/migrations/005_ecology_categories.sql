begin;
create or replace function public.point_category(n text) returns text language sql immutable as $$
 select case when n ~* '^A[-0-9 ]' then '대기질'
 when n ~* '^(GW|G)[-0-9 ]' then '지하수질'
 when n ~* '^(SW|W)[-0-9 ]' then '지표수질'
 when n ~* '^(NV|N|V)[-0-9 ]' then '소음·진동'
 when n ~* '^S[-0-9 ]' then '토양' else '기타' end
$$;
alter table public.points add column if not exists category text;
update public.points set category=public.point_category(name) where category is null;
alter table public.photos add column if not exists kind text not null default 'measurement';
alter table public.photos add column if not exists category text;
alter table public.photos alter column point_id drop not null;
alter table public.photos add constraint photo_kind_point check((kind='measurement' and point_id is not null) or (kind='ecology' and point_id is null and category='동·식물상'));
create or replace function public.derive_photo() returns trigger language plpgsql set search_path=public as $$
declare pt points; h double precision;
begin
 if new.kind='measurement' then
  select * into strict pt from points where id=new.point_id and project_id=new.project_id;
  new.category=coalesce(nullif(pt.category,''),public.point_category(pt.name));
 elsif new.kind='ecology' then
  if new.point_id is not null then raise exception 'Ecology photos do not require a measurement point'; end if;
  new.category='동·식물상';
 else raise exception 'Invalid photo kind'; end if;
 if new.year is null and new.quarter is null and new.captured_at is not null then
  new.year=extract(year from new.captured_at at time zone 'Asia/Seoul');
  new.quarter=extract(quarter from new.captured_at at time zone 'Asia/Seoul');
 elsif new.year is null or new.quarter is null then raise exception 'Survey year and quarter are required'; end if;
 if new.kind='ecology' or new.latitude is null or new.longitude is null then new.distance_m=null;
 else
  h=power(sin(radians(new.latitude-pt.latitude)/2),2)+cos(radians(pt.latitude))*cos(radians(new.latitude))*power(sin(radians(new.longitude-pt.longitude)/2),2);
  new.distance_m=6371000*2*atan2(sqrt(least(1,greatest(0,h))),sqrt(greatest(0,1-h)));
 end if;
 new.uploaded_at=now(); return new;
end $$;
revoke all on function public.derive_photo() from public;
-- Existing photo metadata/originals remain unchanged. RLS still isolates projects.
commit;
