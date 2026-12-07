# 똑!똑! redcap 3번방

임원실 앞에서 서서 기다리지 않도록, 직원이 소통(보고·회의·티 미팅·상담) 시간을 신청하고 임원이 승인하는 예약 앱입니다.

- **사용자(보고자) 화면**: 지금 바로 / 예약 신청, 대표 참석자(이름 + 직급)와 외 N명, 내 예약 확인·취소
- **관리 화면**: 재실·업무 중·부재 상태 표시, 승인(요청 시간 또는 시간을 정해서)·반려, 호출, 예약 불가 시간, 구글 캘린더 연동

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
