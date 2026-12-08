-- Existing originals and classifications are preserved. Imported photos may
-- lack EXIF capture time/GPS; missing evidence must remain NULL, never invented.
begin;
alter table public.photos add column if not exists source text not null default 'camera';
alter table public.photos add column if not exists time_source text not null default 'device';
alter table public.photos add column if not exists timezone_assumed boolean not null default false;
alter table public.photos add column if not exists content_type text not null default 'image/jpeg';
alter table public.photos add column if not exists original_name text not null default '';
alter table public.photos alter column captured_at drop not null;
alter table public.photos alter column latitude drop not null;
alter table public.photos alter column longitude drop not null;
alter table public.photos alter column accuracy_m drop not null;
alter table public.photos alter column distance_m drop not null;
alter table public.photos alter column gps_at drop not null;
alter table public.photos alter column is_mocked drop not null;
do $$ declare c record; begin
 for c in select conname from pg_constraint where conrelid='public.photos'::regclass and contype='c' and pg_get_constraintdef(oid) like '%storage_path%' loop
  execute format('alter table public.photos drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.photos add constraint photo_source_check check(source in ('camera','import'));
alter table public.photos add constraint photo_time_source_check check(time_source in ('device','exif','manual','unknown'));
alter table public.photos add constraint photo_content_check check(content_type in ('image/jpeg','image/png'));
alter table public.photos add constraint photo_original_path_check check(storage_path=project_id::text||'/'||created_by::text||'/'||id::text||case when content_type='image/png' then '.png' else '.jpg' end);
alter table public.photos add constraint camera_evidence_required check(source='import' or (captured_at is not null and latitude is not null and longitude is not null and accuracy_m is not null and gps_at is not null));
create or replace function public.derive_photo() returns trigger language plpgsql set search_path=public as $$
declare pt points; h double precision;
begin
 select * into strict pt from points where id=new.point_id and project_id=new.project_id;
 if new.year is null and new.quarter is null and new.captured_at is not null then
  new.year=extract(year from new.captured_at at time zone 'Asia/Seoul');
  new.quarter=extract(quarter from new.captured_at at time zone 'Asia/Seoul');
 elsif new.year is null or new.quarter is null then
  raise exception 'Survey year and quarter are required';
 end if;
 if new.latitude is null or new.longitude is null then new.distance_m=null;
 else
  h=power(sin(radians(new.latitude-pt.latitude)/2),2)+cos(radians(pt.latitude))*cos(radians(new.latitude))*power(sin(radians(new.longitude-pt.longitude)/2),2);
  new.distance_m=6371000*2*atan2(sqrt(least(1,greatest(0,h))),sqrt(greatest(0,1-h)));
 end if;
 new.uploaded_at=now();return new;
end $$;
revoke all on function public.derive_photo() from public;
update storage.buckets set allowed_mime_types=array['image/jpeg','image/png'] where id='originals';
drop policy if exists originals_add on storage.objects;
create policy originals_add on storage.objects for insert to authenticated with check(bucket_id='originals' and public.can_read_object(name) and split_part(name,'/',2)=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png)$');
commit;
