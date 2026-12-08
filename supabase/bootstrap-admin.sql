-- Run only in the Supabase SQL Editor as the project owner.
-- 1. Create this user's Auth account first. 2. Replace the email below.
-- This cannot be run by the mobile or web client.
update public.profiles p set role='admin', display_name='전체 관리자'
from auth.users u where p.id=u.id and u.email='REPLACE_WITH_YOUR_ADMIN_EMAIL';
select p.id,p.role,p.display_name from public.profiles p join auth.users u on u.id=p.id
where u.email='REPLACE_WITH_YOUR_ADMIN_EMAIL';
