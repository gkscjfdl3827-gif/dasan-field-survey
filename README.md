# Dasan Field Survey

독립 현장조사 Android 앱과 PC 관리자 웹 GIS입니다. 측정수치는 관리하지 않습니다.

## 실행

Node.js 24, pnpm 11, Python 3.12 이상이 필요합니다.

```powershell
pnpm install --frozen-lockfile
python -m pip install -r requirements.txt
Copy-Item .env.example .env
pnpm start
```

`.env`에는 본인의 Supabase 프로젝트 URL·Publishable 키·브이월드 키를 입력합니다. 관리자 웹 기본 주소는 **http://127.0.0.1:8788/** 입니다. 실제 데이터는 본인이 연결한 Supabase DB와 비공개 Storage에 저장됩니다. 신규 프로젝트는 [설정 안내](docs/SETUP.md)를 따르세요. 기존 프로젝트에는 적용하지 않은 마이그레이션만 순서대로 적용하세요.

키 없이 화면과 기능을 확인하려면 `pnpm demo`를 실행하고 **로컬 데모 시작**을 누르세요. 데모는 가상 자료를 별도의 로컬 `data/` 폴더에 저장합니다. Supabase 자료와 연결되지 않습니다. 포트는 `PORT` 환경변수로 바꿀 수 있습니다.

## 웹 GIS와 현장 기록

- 공통 사업지구를 사용하는 독립 3개 업무 메뉴: 측정지점, 정온시설, 조망점 선정
- 조망점: 외곽 1km 실제 DEM/단순 건물 3D 모델, 2D·3D 양방향 선택, 조망 시점, 사업지구 높이, PNG 및 앱 지점 연동 ([사용 및 제한](docs/terrain.md))
- 브이월드 일반·위성지도, 분야별 색상과 번호 원형 마커, 범례와 전체 이름·주소 팝업
- 지점명 클릭으로 지도 이동, 구역계별 표시 켜기·끄기
- 지도·지점 선택과 연동한 카카오 로드뷰 패널 및 새 창 연결 ([설정](docs/roadview.md))
- 사업지구 500m 버퍼와 거리 변경, GIS건물통합정보 기반 정온시설 후보 분류·이격거리·검토·제외·지점 등록·엑셀 출력 ([사용 및 제한](docs/facilities.md))
- 주소 기반 엑셀 등록과 주소 검색, 확인 후 일괄 등록. 위도·경도는 선택 입력
- KML·ASCII DXF를 GeoJSON으로 변환, 국내에서 쓰이는 23종 좌표계 비교와 위치 미리보기
- 구역계의 좌표계가 모호하면 후보를 직접 확인. 임의 원점의 도면은 기준점 없이 자동 보정하지 않음
- PDF/HWPX 결과보고서, 업로드 순서로 분야별 4칸 사진 배치, 점검기간·특이사항 입력
- A4 가로 위치도 3508×2480 출력, 정북·축척·범례·구역계·동식물상 촬영 위치 표시
- 먼 경계나 지나치게 넓은 경계는 보고서에서 기본 제외하고 사용자가 선택 가능
- 사진·지점·구역계 휴지통과 복원. 삭제 자료는 지도와 새 보고서·ZIP에서 제외

## Android

Flutter 3.50.1, JDK 17, Android SDK 환경에서:

```powershell
cd mobile
flutter pub get
flutter analyze
flutter test
flutter build apk --debug --target-platform android-arm64
```

APK의 최초 연결 화면에 본인의 Supabase 공개 연결정보를 입력합니다. 지도 키를 포함한 자체 테스트 빌드는 `mobile/config.example.json`을 `mobile/config.json`으로 복사해 설정한 후 `--dart-define-from-file=config.json`을 사용합니다. **service_role·Secret 키를 앱에 넣지 마세요.** 키가 들어간 APK는 이 저장소에 올리지 않습니다.

실시간 전경 GPS 추적, 현재 위치 따라가기, 외부 길찾기, 카메라 촬영·과거 사진 업로드, 추가지점, 동식물상 연속 촬영, 선택 연도·분기 분류, 촬영일시·좌표·정확도·이격거리·원본 해시를 지원합니다. SQLite 큐는 같은 계정의 미전송 원본을 보관하고 재시도합니다.

## 권한과 보관

관리자는 전체 사업을 관리하고 직원은 배정 사업에 접근합니다. 직원은 본인이 올린 사진만 삭제·복원하고 지점·구역계는 관리자가 관리합니다. 지점을 휴지통으로 보내면 연결된 활성 사진도 함께 이동합니다. 휴지통은 원본을 물리적으로 지우지 않으므로 저장 용량은 줄지 않습니다. 복원 시 같은 이름의 활성 지점이 있으면 충돌을 먼저 해결해야 합니다.

공개 소스에는 실제 프로젝트 설정, 사용자 정보, 사업자료, 사진, DXF/KML 원본, 운영 DB, 서명키 및 설정 포함 APK를 넣지 않습니다. 보고서 템플릿은 본문·미리보기를 비운 공개용 사본이며 테스트 사진은 합성 이미지입니다.

## 검증

```powershell
pnpm test
node scripts/check-public.mjs
cd mobile
flutter analyze
flutter test
```

HTTP 업로드·보고서·ZIP·삭제/복원, PostgreSQL RLS, 좌표계 변환, 보고서 범위 판별을 검사합니다. `PYTHON_BIN`을 지정하면 서버 HWPX 생성도 검사합니다. 실제 Supabase·휴대폰 테스트와 로컬 검사는 구분해야 합니다. GitHub Actions는 설정 없는 합성자료로만 테스트합니다.

앱 종료 상태의 백그라운드 업로드와 오프라인 지도 다운로드는 지원하지 않습니다. 오프라인 캐시는 다른 기기의 삭제·배정 변경을 즉시 알 수 없으며 새 보고서 작성 전에는 최신 서버 자료와 지도 연결이 필요합니다. HWPX의 최종 편집·인쇄 배치는 사용하는 한글 버전에서 확인하세요. DXF는 직선 도형 위주이며 곡선 bulge·블록·외부참조는 지원하지 않습니다.
