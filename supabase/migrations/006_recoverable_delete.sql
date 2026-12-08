begin;
alter table public.points add column if not exists deleted_at timestamptz, add column if not exists deleted_by uuid references public.profiles, add column if not exists deletion_batch uuid;
alter table public.photos add column if not exists deleted_at timestamptz, add column if not exists deleted_by uuid references public.profiles, add column if not exists deletion_batch uuid;
alter table public.layers add column if not exists deleted_at timestamptz, add column if not exists deleted_by uuid references public.profiles, add column if not exists deletion_batch uuid;
alter table public.points drop constraint if exists points_project_id_name_key;
create unique index if not exists points_active_name on public.points(project_id,name) where deleted_at is null;
create or replace view public.active_points with (security_invoker=true) as select * from public.points where deleted_at is null;
create or replace view public.active_photos with (security_invoker=true) as select ph.* from public.photos ph where ph.deleted_at is null and (ph.point_id is null or exists(select 1 from public.points pt where pt.id=ph.point_id and pt.project_id=ph.project_id and pt.deleted_at is null));
create or replace view public.active_layers with (security_invoker=true) as select * from public.layers where deleted_at is null;
create or replace view public.trash_items with (security_invoker=true) as
 select id,project_id,'points'::text as resource_type,name as label,deleted_at,deleted_by,created_by from public.points where deleted_at is not null
 union all select id,project_id,'photos',coalesce(category,'사진')||' · '||coalesce(captured_at::text,uploaded_at::text),deleted_at,deleted_by,created_by from public.photos where deleted_at is not null
 union all select id,project_id,'layers',name,deleted_at,deleted_by,null::uuid from public.layers where deleted_at is not null;
grant select on public.active_points,public.active_photos,public.active_layers,public.trash_items to authenticated;
revoke all on public.active_points,public.active_photos,public.active_layers,public.trash_items from anon;
create or replace function public.set_resource_deleted(p_type text,p_id uuid,p_deleted boolean) returns void
language plpgsql security definer set search_path=public as $$
declare r record; batch uuid; parent_deleted boolean;
begin
 if auth.uid() is null or p_type not in ('points','photos','layers') then raise exception '자료 종류 또는 로그인을 확인하세요.'; end if;
 execute format('select * from public.%I where id=$1',p_type) into r using p_id;
 if r.id is null or not public.can_access(r.project_id) then raise exception '자료에 접근할 수 없습니다.'; end if;
 perform pg_advisory_xact_lock(hashtext(r.project_id::text));
 execute format('select * from public.%I where id=$1 for update',p_type) into r using p_id;
 if not public.is_admin() then
  if p_type <> 'photos' then raise exception '지점과 구역계는 관리자만 삭제·복원할 수 있습니다.'; end if;
  if r.created_by <> auth.uid() then raise exception '본인이 등록한 사진만 삭제·복원할 수 있습니다.'; end if;
 end if;
 if p_type='photos' and not p_deleted and r.point_id is not null then
  select deleted_at is not null into parent_deleted from public.points where id=r.point_id;
  if parent_deleted then raise exception '측정지점을 먼저 복원하세요.'; end if;
 end if;
 if p_deleted then
  if r.deleted_at is not null then return; end if;
  batch=gen_random_uuid();
  execute format('update public.%I set deleted_at=now(),deleted_by=auth.uid(),deletion_batch=$1 where id=$2',p_type) using batch,p_id;
  if p_type='points' then update public.photos set deleted_at=now(),deleted_by=auth.uid(),deletion_batch=batch where point_id=p_id and project_id=r.project_id and deleted_at is null; end if;
 else
  if r.deleted_at is null then return; end if;
  batch=r.deletion_batch;
  execute format('update public.%I set deleted_at=null,deleted_by=null,deletion_batch=null where id=$1',p_type) using p_id;
  if p_type='points' then update public.photos set deleted_at=null,deleted_by=null,deletion_batch=null where project_id=r.project_id and deletion_batch=batch; end if;
 end if;
end $$;
revoke all on function public.set_resource_deleted(text,uuid,boolean) from public,anon;
grant execute on function public.set_resource_deleted(text,uuid,boolean) to authenticated;
create or replace function public.guard_active_photo_point() returns trigger language plpgsql set search_path=public as $$
begin
 new.deleted_at=null; new.deleted_by=null; new.deletion_batch=null;
 perform pg_advisory_xact_lock(hashtext(new.project_id::text));
 if new.point_id is not null and not exists(select 1 from public.points where id=new.point_id and project_id=new.project_id and deleted_at is null) then raise exception '삭제된 측정지점에는 사진을 등록할 수 없습니다.'; end if;
 return new;
end $$;
drop trigger if exists guard_active_photo_point on public.photos;
create trigger guard_active_photo_point before insert on public.photos for each row execute function public.guard_active_photo_point();
revoke all on function public.guard_active_photo_point() from public;
commit;
