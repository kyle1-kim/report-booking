# 똑!똑! redcap 3번방

임원실 앞에서 서서 기다리지 않도록, 직원이 미팅(보고·회의·티 미팅·상담) 시간을 신청하고 임원이 승인하는 예약 앱입니다.

### 사용자(보고자) 화면
- **지금 바로 / 예약 신청:** 날짜·시간, 미팅 종류, 대표 참석자(이름, 직급은 선택)와 외 N명, 내용
- **이름으로 내 예약 찾기:** 이름 + 비밀번호로 어느 기기에서든 조회·취소, 알림 메일 확인·수정 (Google 버전)
- 브라우저에는 아무것도 저장하지 않습니다
- 모바일 1단, PC 2단 반응형

### 관리 화면 (소유자 전용)
- **오늘 미팅 일정**, **승인 대기**(요청 시간으로 확정 / 시간 정해 확정 / 반려), 미팅 시작·종료
- **내 일정:** 달력 + 하루 시간표 (미팅·승인 대기·구글 캘린더·예약 불가를 한눈에)
- **지연 상태 알림:** 알릴 내용과 돌아오는 시간(오전/오후 · 시 · 15분 단위)을 직원 화면에 표시
- **구글 캘린더 연동:** 바쁜 시간만 합쳐서 예약 불가로 반영(일정 제목은 공유 데이터에 넣지 않음), 확정한 미팅은 소유자 캘린더에만 등록
- **예약 불가 시간** 직접 지정
- **메일 알림** (Google 버전): 확정할 때만 직원에게 안내 메일

## 폴더 구성

| 경로 | 내용 |
|---|---|
| `index.html` | 앱 본문 (화면·로직). 두 버전이 함께 씁니다 |
| `dist/index.html` | claude.ai 아티팩트로 게시하는 파일 (`index.html`을 감싼 것) |
| `google/Code.gs` | Google Apps Script 서버: 저장(스프레드시트)·권한 검사·구글 캘린더 |
| `google/shim.html` | 앱이 쓰는 저장·사용자·캘린더 기능을 Apps Script 호출로 바꿔 주는 어댑터 |
| `google/appsscript.json` | Apps Script 설정 (시간대, 권한, 웹앱 공개 범위) |
| `google/build.sh` | `index.html` + `shim.html` → `google/Index.html` 생성 |
| `google/Index.html` | Apps Script에 붙여 넣는 화면 파일 (생성물) |
| `google/배포안내.md` | Google 웹앱 배포 순서 |

## 고친 뒤 다시 만들기

```bash
# Google 버전 화면 파일
./google/build.sh

# claude.ai 아티팩트 파일
{ head -n 1 dist/index.html; cat index.html; printf '\n%s\n' '</body></html>'; } > dist/index.new && mv dist/index.new dist/index.html
```

## 보안 메모

- 이 저장소에는 비밀값이 없습니다. 관리 키(`EXEC_KEY`)와 데이터 시트 ID는 Apps Script의 **스크립트 속성**에만 저장됩니다.
- **관리 링크(`…/exec?key=…`)는 커밋하지 마세요.** 새어 나가면 Apps Script 편집기에서 `resetExecKey`를 실행합니다.
- 예약 데이터는 소유자 드라이브의 스프레드시트에, 일정은 소유자 구글 캘린더에만 있습니다.
- 비공개(Private) 저장소를 권장합니다.
