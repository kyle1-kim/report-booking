#!/bin/sh
# index.html(앱 본문) + shim.html(구글 어댑터) → google/Index.html
cd "$(dirname "$0")/.." || exit 1
{
  printf '%s\n' '<!DOCTYPE html><html><head><base target="_top"><meta charset="utf-8"><style>[hidden]{display:none!important}body{margin:0}</style></head><body>'
  cat google/shim.html
  sed -e 's#Claude에 로그인한 뒤 다시 열어 주세요\.#잠시 뒤 다시 열어 주세요.#' \
      -e 's#이 페이지는 로그인한 조직 구성원만 사용할 수 있습니다\.#서버에 연결하지 못했습니다.#' \
      -e 's#claude.ai나 Claude 앱에서 이 페이지를 열어 주세요\.#관리 링크로 다시 열어 주세요.#' \
      -e "s#처음 한 번은 오른쪽 위 공유 메뉴에서 .*다른 사람에게는 '편집자' 권한을 주지 마세요\.#로그인 없이 누구나 열 수 있습니다. 이 관리 화면은 내 구글 계정이나 관리 링크로만 열리니, 관리 링크는 나만 보관하세요.#" \
      -e '/<meta name="claude:viewport-fit-sides"/d' index.html
  printf '\n%s\n' '</body></html>'
} > google/Index.html
grep -c 'claude.ai' google/Index.html
