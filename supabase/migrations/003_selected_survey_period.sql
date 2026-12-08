-- Preserve the investigation year/quarter selected by the user.
-- captured_at remains the actual camera timestamp. Existing rows are untouched.
begin;
create or replace function public.derive_photo() returns trigger language plpgsql set search_path=public as $$
declare pt points; h double precision;
begin
 select * into strict pt from points where id=new.point_id and project_id=new.project_id;
 if new.year is null and new.quarter is null then
  new.year=extract(year from new.captured_at at time zone 'Asia/Seoul');
  new.quarter=extract(quarter from new.captured_at at time zone 'Asia/Seoul');
 elsif new.year is null or new.quarter is null then
  raise exception 'Survey year and quarter must be supplied together';
 end if;
 h=power(sin(radians(new.latitude-pt.latitude)/2),2)+cos(radians(pt.latitude))*cos(radians(new.latitude))*power(sin(radians(new.longitude-pt.longitude)/2),2);
 new.distance_m=6371000*2*atan2(sqrt(least(1,greatest(0,h))),sqrt(greatest(0,1-h)));
 new.uploaded_at=now(); return new;
end $$;
revoke all on function public.derive_photo() from public;
commit;
