# 신규 Supabase 연결

1. 본인의 Supabase 프로젝트를 만듭니다. DB 비밀번호와 Secret·service_role 키를 소스나 채팅에 공유하지 않습니다.
2. SQL Editor에서 `supabase/migrations/001_initial.sql`부터 `006_recoverable_delete.sql`까지 순서대로 적용합니다. 이미 사용 중인 프로젝트는 기존 적용 이력을 확인하고 누락된 파일만 적용합니다.
3. Authentication에서 관리자 계정을 만든 후 `supabase/bootstrap-admin.sql`의 안내에 따라 본인 계정만 관리자로 설정합니다.
4. `.env.example`을 `.env`로 복사하고 본인의 Supabase URL·Publishable 키·브이월드 키를 넣습니다.
5. `pnpm start` 후 http://127.0.0.1:8788/ 에서 관리자 계정으로 로그인합니다.
6. 직원 계정을 만든 뒤 사업에 배정합니다. 원본 사진 버킷은 비공개 상태를 유지합니다.

브이월드 키는 브라우저·앱 지도에 전달되는 클라이언트 인증키입니다. 저장소에 커밋하지 말고 서비스에서 허용하는 도메인 제한과 사용량 설정을 적용하세요. 자체 APK에도 서버 관리자 비밀키를 포함하지 않습니다.

공개용 소스와 기존 운영 자료의 폴더는 분리합니다. 운영 시스템의 `.env`, `mobile/config.json`, `data/`, APK, 사업별 원본 파일을 공개 사본으로 옮기지 않습니다. 기존 Supabase 데이터의 일괄 초기화나 재삽입은 필요하지 않습니다.
