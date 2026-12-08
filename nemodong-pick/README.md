# 네모와 동글이의 오늘의 픽

세 갈래 큐레이션 페이지. 정적 파일만으로 돌아가고 콘텐츠는 `data.json` 하나에서 나옵니다.

- 주소: https://jdstr86.github.io/nemodong-kitchen/nemodong-pick/
- 구성: `index.html` (껍데기) · `assets/style.css` · `assets/app.js` · `data.json` · `assets/img/`

## 매일 갱신하는 법

1. `data.json`의 `updatedAt`을 바꿉니다.
2. `items` 배열에 카드를 더하거나 뺍니다.
3. 사진은 `assets/img/`에 넣고 `img` 경로로 가리킵니다. 사진 출처는 `credit`에 적습니다.
4. 커밋하고 `main`에 푸시하면 GitHub Pages가 다시 빌드합니다(보통 1분 안).
   - `assets/style.css` · `assets/app.js`를 고쳤다면 `index.html` 끝의 `?v=...` 값을 함께 바꿔 주세요. GitHub Pages가 10분간 캐시해서, 값이 같으면 방문자에게 옛 화면이 보입니다.
   - `data.json`만 고칠 때는 값 그대로 두어도 됩니다.

## 카드 한 건의 형식

```json
{
  "id": "deal-example",
  "tabs": ["deal"],
  "title": "제목",
  "reason": "한 줄 추천 이유 (마침표·쉼표 없이)",
  "price": "23,690원",
  "meta": "4L · 리뷰 51,931개",
  "tags": ["#무료응모", "#마감임박"],
  "badge": "무료",
  "deadline": "2026-12-16",
  "img": "assets/img/example.jpg",
  "alt": "사진 설명",
  "credit": "사진 출처",
  "url": "https://example.com",
  "cta": "자세히 보기",
  "kind": "product"
}
```

- `tabs`: `pick`(기분별 픽) · `deal`(할인·특가·경품) · `food`(광주·당근). 한 카드를 여러 탭에 넣을 수 있습니다.
- **전국 / 광주 구분**: `pick`·`deal` 두 탭에는 전국 누구나 해당되는 것만 넣습니다. 광주·북구 같은 특정 지역 조건이 붙은 카드는 `food`(광주·당근) 탭으로 보내고 `#광주혜택` 태그를 답니다. `food` 탭의 맛집 카드는 `#찐맛집` 태그를 답니다.
- `deadline`: `YYYY-MM-DD`. 넣으면 오늘 날짜 기준으로 `D-3` / `오늘 마감` / `마감` 배지를 매일 다시 계산합니다. `badge`보다 우선합니다.
- `img`가 없으면 `icon`(이모지)과 `iconLabel`로 색 타일을 그립니다. 사진이 없는 카드에 다른 사진을 빌려 넣지 않습니다.
- 쿠팡 링크(`link.coupang.com`)는 자동으로 `rel="sponsored"`가 붙고, 그 탭에서 대가성 안내 문구가 보입니다.

## 제휴(텐핑) 소문박스

`index.html`의 `#adbox` 섹션에 텐핑 소문박스 위젯(리스트 형태)이 들어 있습니다. 카드 그리드 아래에 붙고, `기분별 픽`·`할인·특가·경품` 탭에서만 보입니다(어느 탭에 보일지는 `assets/app.js`의 `AD_TABS`에서 정합니다). 위젯 위에 "제휴(텐핑) 광고가 포함되어 있으며…" 안내 문구가 항상 함께 표시됩니다. 위젯 코드는 텐핑 로그인 → 소문박스에서 발급받은 계정 전용 코드라 임의로 고치지 않습니다.

## 탭별 필터

`tabs[].groups`에 필터 묶음을 적습니다. 칩을 누르면 그 태그를 가진 카드만 남고, 같은 칩을 다시 누르면 풀립니다. `food`(광주·당근) 탭은 `종류`(#찐맛집·#광주혜택), `동네`(구), `상황·기분` 세 묶음이라 함께 좁힐 수 있습니다.

## 저장(하트)

브라우저 `localStorage`에만 쌓입니다(서버 없음). 기기를 바꾸면 비어 있습니다. 저장 수 카운터도 이 기기 기준입니다.
