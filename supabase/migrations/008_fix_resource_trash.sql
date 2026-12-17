do $fix$
declare src text;
begin
 src := pg_get_functiondef('public.set_resource_deleted(text,uuid,boolean)'::regprocedure);
 if position('r.point_id' in src)>0 then
  execute replace(src,'r.point_id','(to_jsonb(r)->>''point_id'')::uuid');
 end if;
end $fix$;
select position('r.point_id' in pg_get_functiondef('public.set_resource_deleted(text,uuid,boolean)'::regprocedure))=0 as fixed;
