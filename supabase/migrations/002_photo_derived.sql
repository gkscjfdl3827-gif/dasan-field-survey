begin;
create function public.derive_photo() returns trigger language plpgsql set search_path=public as $$
declare pt points; h double precision;
begin
 select * into strict pt from points where id=new.point_id and project_id=new.project_id;
 new.year=extract(year from new.captured_at at time zone 'Asia/Seoul');
 new.quarter=extract(quarter from new.captured_at at time zone 'Asia/Seoul');
 h=power(sin(radians(new.latitude-pt.latitude)/2),2)+cos(radians(pt.latitude))*cos(radians(new.latitude))*power(sin(radians(new.longitude-pt.longitude)/2),2);
 new.distance_m=6371000*2*atan2(sqrt(least(1,greatest(0,h))),sqrt(greatest(0,1-h)));
 new.uploaded_at=now(); return new;
end $$;
create trigger derive_photo before insert on photos for each row execute function derive_photo();
revoke all on function derive_photo() from public;
commit;
