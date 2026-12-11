# 블로그

의존성 없는 아주 작은 블로그 엔진. 원리는 이것뿐입니다.

```
posts/*.md  →  마크다운을 HTML 로  →  template.html 의 {{빈칸}} 채우기  →  dist/
```

## 파일

| 파일 | 하는 일 |
|---|---|
| `posts/` | 글. `2026-12-11-주소.md` → `/주소/` |
| `pages/` | 고정 페이지. `about.md` → `/about/` |
| `media/` | 이미지·파일. `![설명](/media/a.png)` |
| `site.json` | 사이트 이름, 주소, 설명 |
| `template.html` | 모든 페이지의 HTML 틀 |
| `style.css` | 디자인 (종이: 미색 바탕, 명조 본문) |
| `build.js` | 엔진 전부 |

## 글쓰기

```
node build.js new 글 제목      # posts/ 에 파일 생성
node build.js serve            # http://localhost:4000 미리보기 (저장 후 새로고침)
git push                       # GitHub 가 빌드해서 올림
```

Node 가 없어도 GitHub 웹에서 `posts/` 에 파일을 만들고 커밋하면 발행됩니다.

```markdown
---
title: 글 제목
description: 검색 결과에 보일 한두 문장
tags: [Docker, Kubernetes]
---

본문
```

선택 항목: `date: 2026-12-11` (파일명 날짜 대신), `permalink: /옛/주소/` (주소 직접 지정), `draft: true` (발행 안 함)

## 마크다운

`#` 제목, 문단, `-` / `1.` 목록(두 칸 들여쓰면 한 단계 안쪽), `>` 인용, ```` ``` ```` 코드, `| 표 |`, `---`, `**굵게**`, `*기울임*`, `` `코드` ``, `[링크](주소)`, `![그림](주소)`.
그 밖에는 HTML 을 그대로 쓰면 됩니다. HTML 덩어리는 빈 줄에서 끝나니 안에 빈 줄을 넣지 마세요.

## 배포 (GitHub Pages)

저장소 Settings → Pages → Source 를 **GitHub Actions** 로. `main` 에 push 하면 `.github/workflows/deploy.yml` 이 `node build.js` 를 돌려 올립니다. 내 도메인은 같은 화면의 Custom domain 에 입력합니다 (`site.json` 의 `url` 과 같게).
