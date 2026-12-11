# term-hierarchy-fpv

[term-hierarchy](https://github.com/Y1OO5B-Lrnng/term-hierarchy)의 용어 계층도를 1인칭 시점 FPV(First-Person View)로, 우주에 떠 있는 무중력 상태에서 둘러보는 실험 저장소.

- 상태: M2 이동까지 완료 (2026-12-11). 2D minimap(M3)부터는 아직 없음
- 지금 계층도는 모든 용어를 한 장에 펼친 조감도(exocentric view)임. 이 저장소는 용어 하나에 서서 이웃 용어만 보는 자기 중심 시점(egocentric view)을 만들고, 그 방식이 정말 더 잘 기억되는지 잰 뒤 term-hierarchy에 넣을지 정함

## 따로 저장소를 두는 이유

- term-hierarchy는 완성된 계층도를 모아 GitHub Pages로 보여 주는 곳이라, 시험 중인 화면과 실험 기록을 섞지 않음
- 효과가 확인되면 term-hierarchy의 각 계층도에 보기 전환(2D와 1인칭)으로 옮기고, 이 저장소는 실험 기록으로 남김

## 데이터

- 새로 입력하지 않음. term-hierarchy HTML(HyperText Markup Language) 안의 `SECTIONS`, `T`, `INC`, `COMP`, `REL`을 그대로 읽음
- 배열의 순서: `INC`는 `[상위, 하위]`, `COMP`는 `[구성 요소, 전체]`, `REL`은 `[용어, 용어, 이름표, 주의]`
- `tools/extract.mjs`가 옆 폴더에 clone해 둔 term-hierarchy에서 계층도마다 JSON(JavaScript Object Notation) 파일을 만들고, 원본 commit hash를 함께 적음
- 계층도마다 자동 밑줄 규칙이 다름. `oop.html`, `network.html`은 한국 대응어에만 밑줄을 치고, `web-api-backend.html`, `llm-app.html`은 원어와 별칭에도 침. 그래서 `extract.mjs`는 규칙을 새로 짜지 않음. 페이지 script에서 「선 범례」 주석 앞까지를 잘라 Node `vm`에서 실행하고, 페이지 자신의 `defHTML()`, `notesHTML()`, `nameHTML()`로 결과를 얻음
- 대상 계층도와 용어 수: `oop.html` 80, `network.html` 83, `web-api-backend.html` 156, `llm-app.html` 140. `language-family.html`은 계층도와 형식이 달라 건너뜀

`data/<계층도>.json`에 든 것

| 항목 | 내용 |
|---|---|
| `source` | 원본 파일 이름, term-hierarchy commit hash, commit하지 않은 변경이 있었는지, 파일 hash. hash는 줄바꿈을 LF(Line Feed)로 맞춘 뒤 계산해서 Windows와 Mac에서 같게 나옴 |
| `title`, `sections`, `layout` | 페이지 제목, 구획, 2D 배치 (minimap에 씀) |
| `counts`, `cycles` | 용어와 관계의 개수, 서로의 # 정의에 나오는 짝 |
| `terms[].links.def` | # 정의의 밑줄이 가리키는 용어 id. 나온 순서대로이고, 「뒤」 방향의 재료 |
| `terms[].links.notes` | ※ 문장에만 나온 밑줄의 용어 id |
| `terms[].html` | 페이지 함수가 그린 이름, # 정의, ※ 문장의 HTML. term-hierarchy의 CSS(Cascading Style Sheets) class를 그대로 씀 |
| `terms[].term` | 원본 용어 객체 그대로 |
| `inc`, `comp`, `rel` | 원본 관계 배열 그대로 |

`data/index.json`에는 계층도 목록과 개수가 있음.

## 실행 방법

### 1인칭 화면 보기 (M1)

`index.html`은 `data/`의 JSON을 읽으므로 web server로 열어야 함. 파일을 더블클릭해 열면 browser가 JSON 읽기를 막음.

```sh
git clone https://github.com/Y1OO5B-Lrnng/term-hierarchy-fpv
cd term-hierarchy-fpv
python -m http.server 8000              # 또는 VS Code의 Live Server로 index.html을 엶
# browser에서 http://localhost:8000/ 을 엶
```

- 조작
    - drag나 화살표 키로 둘러봄. 1 앞, 2 오른쪽, 3 뒤, 4 왼쪽, 5 위, 6 아래 키로 그 방향을 봄
    - 카드를 누르면 그 용어로 날아감. 아래 설명의 밑줄 친 용어도 그 카드가 공간에 있으면 날아가고, 없으면 순간 이동함
    - `/` 키나 「용어 찾기」 칸에 용어를 치고 Enter를 누르면 그 용어로 순간 이동함
    - 지나온 길의 앞 칸, 「뒤로」 단추, Backspace 키, browser의 뒤로 가기로 돌아감
    - 「목록 보기」는 같은 내용을 글 목록으로 보여 줌
- 주소 뒤에 붙이는 조건: `?h=oop`(계층도), `&t=embedding`(시작 용어), `&yaw=90&pitch=0`(시작 시점), `&selftest=1`(자체 검사)
- GitHub Pages는 아직 꺼져 있음. 저장소 Settings의 Pages에서 Branch를 `main`, 폴더를 `/ (root)`로 고르면 `https://y1oo5b-lrnng.github.io/term-hierarchy-fpv/`에서 열림

### 데이터 다시 뽑기 (M0)

Node 18 이상만 있으면 됨. 외부 package는 쓰지 않음. term-hierarchy를 이 저장소 옆 폴더에 clone해 둠.

```sh
git clone https://github.com/Y1OO5B-Lrnng/term-hierarchy
node tools/extract.mjs                  # 옆 폴더 ../term-hierarchy를 읽음
node tools/extract.mjs ../다른/경로      # term-hierarchy가 다른 곳에 있을 때
```

- 계층도마다 「통과」나 「실패」와 개수를 출력하고, `data/`의 JSON을 새로 씀
- 검사 네 가지: 용어 수가 원문과 같음, id가 겹치지 않음, 관계 배열의 id가 모두 있음, 밑줄의 id가 모두 있음. 하나라도 걸리면 종료 코드 1
- term-hierarchy를 고친 뒤에는 다시 돌리고, `data/`의 변경을 함께 commit함

## 방향 문법

용어 하나에 떠 있을 때, 관계의 종류마다 방향을 하나씩 정함. 위치에 뜻이 있어야 3D가 장식이 되지 않기 때문.

| 방향 | 놓는 용어 | 데이터 |
|---|---|---|
| 떠 있는 자리 | 지금 용어. 화면 아래에 # 정의와 ※ 문장 | `T` |
| 위 | 상위 범주, 나를 구성 요소로 가진 전체 | `INC` 상위, `COMP` 전체 |
| 아래 | 나의 구성 요소나 수단 | `COMP` 구성 요소 |
| 왼쪽 | 형제 (상위 범주가 같은 용어) | `INC` |
| 오른쪽 | 혼동 주의 짝과 그 밖의 관련 용어 | `REL` |
| 뒤 | 선행 개념: 지금 용어의 # 정의에 나오는 용어 | 자동 밑줄 |
| 앞 | 다음 개념: 나의 하위 범주, 지금 용어를 # 정의에 쓰는 용어 | `INC` 하위, 자동 밑줄을 거꾸로 |

배치 규칙
- 한 용어가 여러 방향에 걸리면 위, 아래, 왼쪽, 오른쪽, 뒤, 앞 순서로 먼저 걸린 방향에만 둠
- 한 방향에 6개 이상이면 5개만 보이고 나머지는 「더 보기」로 펼침. 펼치면 한 쪽에 13개씩 보이고 「다음 쪽」으로 넘김 (2026-12-11 M1에서 더함. 한 방향에 38개까지 몰리는 경우가 있어 한꺼번에 펼치면 화면에 다 들어오지 않음)
- 두 용어가 서로의 # 정의에 나오면 순환 정의로 보고, 정의 점검 목록에 올림

2026-12-11에 두 번째 턴 설계에서 바꾼 점
- 「나를 구성 요소로 가진 전체」를 둘 방향이 없어서 위에 넣음
- 「하위 범주」를 둘 방향이 없어서 앞에 넣음. 하위 범주는 대개 지금 용어를 정의에 쓰므로 다음 개념과 겹침

`llm-app.html` 데이터로 계산한 예: embedding에 떠 있을 때

| 방향 | 용어 |
|---|---|
| 위 | vector |
| 아래 | embedding model |
| 왼쪽 | 없음 |
| 오른쪽 | chunk, vector DB(database), semantic search |
| 뒤 | 없음 (정의에 나오는 vector가 이미 위에 있음) |
| 앞 | Chroma, `similarity_search()`, vectorstore, collection, `embedding_function` |

M0의 밑줄 데이터로 계산한 140개 전체의 특징
- 모든 용어가 이웃을 하나 이상 가짐. 막다른 용어는 없음
- 7개 용어는 한 방향에 6개 이상이 몰림. 가장 많은 LLM(Large Language Model)은 한 방향에 17개라, 배치 규칙의 5개 제한이 필요함
- 순환 정의 짝 9개: LLM과 token, message와 role, `Runnable`과 `stream()`, `Runnable`과 `invoke()`, `Runnable`과 `batch()`, LangGraph와 state, LangGraph와 node, node와 state, `Element`와 unstructured
- 설계 때는 이름이 정의에 그대로 나오는지만 보고 근사 계산해서 순환 정의 짝을 7개로 적었음. LangGraph의 두 짝이 빠져 있었음
- 다른 계층도의 순환 정의 짝: `oop.html` 12개, `network.html` 2개, `web-api-backend.html` 15개

## 화면과 조작

- 공간: 우주에 떠 있는 무중력 상태 (2026-12-11 사용자 요청으로 「걸어 다니기」에서 바꿈). 바닥과 중력이 없어 위와 아래도 앞뒤와 똑같이 둘러봄. 별은 공간에 고정되어 시점을 돌리면 함께 돌고, 용어 카드는 제자리에서 천천히 떠다님
- 보이는 범위: 이웃 용어는 선명하게, 두 단계 떨어진 용어는 흐리게, 그 너머는 숨김. 아직 만들지 않음(M3.1). 지금은 이웃 카드가 모두 같은 거리(900px)에 있음
- 카드 글자: 가운데 정렬 (2026-12-11 사용자 요청)
- 이동(M2): 카드를 누르면 그 카드 쪽으로 돌면서 날아감. 카드가 다가와 커지다가 빛이 잠깐 번쩍한 뒤, 새 용어 자리에 미끄러지듯 도착함
- 도착한 뒤에는 날아온 방향을 계속 바라봄 (2026-12-11 M2에서 정함). 무중력에서 관성대로 흘러가는 느낌이고, 위로 날면 새 용어의 상위 범주가, 뒤로 날면 선행 개념이 이어서 보임. 앞을 보려면 1 키를 누름
- 순간 이동: 검색, 지나온 길, 뒤로 가기는 날지 않음. 화면이 잠깐 어두워졌다가 앞쪽을 보며 미끄러지듯 도착함
- 지나온 길: 위 막대 아래에 최근 8곳이 「A → B → C」로 이어 붙음. browser 방문 기록과 같은 기록이라, 앞 칸을 누르거나 browser의 뒤로 가기를 써도 같은 곳으로 돌아감
- minimap: 화면 구석에 지금의 2D 계층도를 작게 두고 현재 위치를 표시함. 1인칭에서 잃기 쉬운 「지금 어디쯤인지」를 보완함
- 글자: 용어 카드가 늘 나를 향하게 돌림(billboard). 기울어진 글자를 피함
- 시점 돌리기: drag와 화살표 키. Pointer Lock은 sandbox가 걸린 iframe에서 막히므로 쓰지 않음 (claude.ai 아티팩트도 iframe임)
- 움직임 줄이기 설정(`prefers-reduced-motion`)이 켜져 있으면 이동 animation을 끔
- 키보드만으로 모든 용어에 갈 수 있게 하고, 화면 낭독기용 목록 보기를 함께 둠

## 기술

- term-hierarchy와 같은 규칙: HTML 파일 하나, 외부 library 없음
- CSS 3D transform(`perspective`, `transform-style: preserve-3d`, `rotateY`, `translateZ`)과 JavaScript drag로 만듦. 용어가 80~156개라 WebGL은 쓰지 않음
- 글자가 HTML로 남으므로 term-hierarchy의 색, 설명 상자, 밑줄 표시를 다시 씀
- GitHub Pages판은 `data/`의 JSON을 읽음. claude.ai 아티팩트판은 JSON을 HTML 안에 넣은 파일 하나로 따로 만듦

## 효과 측정

- 질문: 1인칭으로 공부한 용어가 2D로 공부한 용어보다 다음 날 더 잘 떠오르나
- 방법: 한 계층도의 용어를 무작위로 반씩 나눔. 반은 2D, 반은 1인칭으로 같은 시간 동안 공부함. 다음 날 용어 이름만 보고 # 정의를 적어, 맞힌 비율을 비교함
- 반복: 계층도를 바꿔 최소 2번. 두 번째에는 2D와 1인칭에 배정하는 절반을 맞바꿈
- 판정: 차이가 용어 단위 bootstrap 신뢰구간 밖이면 개선 또는 회귀, 안이면 노이즈
- 대상: 처음 보는 용어가 많아야 공정함. term-hierarchy에서 초안을 쓰고 있는 llm-model 계층도로 첫 실험을 함
- 한계: 참여자가 나 한 명이라 일반화할 수 없음

근거
- Krokos 외(2018): VR(Virtual Reality) headset 조건이 desktop 조건보다 회상 정확도가 8.8% 높았음. 단 두 조건 모두 3D였고, 2D와 비교한 연구는 아님
- Ware와 Franck(1996): 3D graph를 입체로 보여 주고 머리 움직임에 맞춰 시점을 바꾸자, 이해할 수 있는 graph 크기가 3배가 됨. 머리 움직임 연동만 쓰면 2.2배, 입체만 쓰면 1.6배라 움직임 단서가 더 중요했음
- Munzner: 추상 network를 3D로 그리려면 신중한 정당화가 필요하다고 경고함 (가려짐, 원근 왜곡, 기울어진 글자)
- desktop browser에서 1인칭과 2D의 기억 효과를 비교한 직접 증거는 찾지 못함. 그래서 직접 잼

## 단계

| 단계 | 할 일 | 끝났다고 볼 기준 |
|---|---|---|
| M0 데이터 (완료) | `tools/extract.mjs`로 계층도 4개를 JSON으로 뽑음 | 용어 수가 원본과 같고, `INC`, `COMP`, `REL`이 가리키는 id가 모두 있음 |
| M1 정지 화면 (완료) | 한 용어에 떠서 여섯 방향의 이웃을 보여 주고, 누르면 그 용어로 바뀜 | `llm-app.html`의 140개 용어 모두에서 오류 없이 열림 |
| M2 이동 (완료) | 떠서 날아가는 이동 animation, 지나온 길, 검색 순간 이동 | 움직임 줄이기 설정에서 animation이 꺼짐 |
| M3 minimap | 2D 계층도를 작게 두고 현재 위치를 표시 | minimap을 눌러도 그 용어로 이동함 |
| M3.1 거리감 (추가) | 바로 이웃은 가깝고 선명하게, 두 단계 떨어진 용어는 멀고 흐리게, 그 너머는 숨김. 「화면과 조작」의 「보이는 범위」를 구현함. 같은 방향 안에서도 혼동 주의 짝은 더 가까이 둠 | 자체 검사에서 모든 용어의 두 단계 이웃 카드가 바로 이웃 카드보다 멀리 놓임 |
| M3.2 세 축의 선 (추가) | 나를 지나는 앞뒤, 좌우, 위아래 세 축을 희미한 선으로 그리고, 축 끝에 방향 이름을 둠 | 시점을 돌려도 축이 공간에 고정되고, 1~6 키로 본 방향의 축 끝 이름이 화면 가운데 가까이 보임 |
| M3.3 관계선 animation (추가) | 나와 이웃 카드를 관계 종류별 선으로 이음. 모양은 2D 계층도와 같게 함(포함 실선, 구성 화살표, 관련 점선, 혼동 주의 주황 점선). 도착할 때 선이 그려지는 animation을 두고, 움직임 줄이기 설정이면 바로 그림 | 모든 카드에 선이 하나씩 이어지고, 모양이 2D 계층도 범례와 같음 |
| M3.4 한 우주 (추가) | 4개 계층도를 한 공간의 구역으로 놓아 하나의 프로그램으로 실행함. 구역 사이는 순간 이동으로 오가고, 여러 계층도에 함께 나오는 이름(예: server, client, token)을 구역 사이의 다리로 표시함. 이름만 같고 뜻이 다른 경우(예: 인증 token과 LLM의 token)는 혼동 주의로 표시 | 계층도 선택 없이 459개 용어가 한 공간에서 열리고, 다른 구역으로 가도 지나온 길이 이어짐 |
| M4 아티팩트판 | JSON을 넣은 HTML 파일 하나 | claude.ai 아티팩트에서 drag와 키보드로 돌아감 |
| M5 효과 측정 | 위 실험 | 결과 카드 |
| M6 옮기기 (조건부) | 효과가 있으면 term-hierarchy에 보기 전환으로 넣고, writing-rules.md에 1인칭 절(방향 문법, 보이는 범위, 이동)을 새로 씀 | term-hierarchy 계층도에서 2D와 1인칭을 오갈 수 있음 |

M3.1~M3.4는 2026-12-11 사용자 요청으로 더한 단계
- 다른 문서가 M4~M6 번호로 가리키므로, 기존 번호는 그대로 두고 M3과 M4 사이에 끼움
- 효과 측정(M5)은 이 단계들로 화면이 갖춰진 뒤에 함
- M3.4를 하면 M3의 minimap도 우주 전체를 보여 주도록 바꿈

M0 결과 (2026-12-11, term-hierarchy commit `922fcd4` 기준)
- 4개 계층도 모두 검사 네 가지를 통과함
- 페이지 전체를 headless Edge로 실행해 얻은 밑줄과도 대조함: 밑줄 1,556개 중 불일치 0개, 페이지 JavaScript 오류 0개. 이 대조는 Windows에서 한 번 한 것이고, 대조 script는 저장소에 넣지 않음

M1 결과 (2026-12-11)
- `?selftest=1`로 4개 계층도의 용어 459개를 모두 열어 봄: 오류 0개. 방향마다 카드 수가 맞는지, 「더 보기」로 펼친 쪽을 모두 넘겼을 때 카드가 빠짐없이 나오는지, 카드를 누르면 그 용어로 이동하는지 확인함
- 「더 보기」가 붙는 방향: `llm-app.html` 7곳, `oop.html` 8곳, `network.html` 14곳, `web-api-backend.html` 20곳
- headless Edge로 찍은 화면에서 카드 배치, 별, 아래 설명, 「더 보기」를 눈으로 확인함

M2 결과 (2026-12-11)
- 자체 검사에 세 가지를 더함: 모든 용어가 자기 화면 이름으로 찾아지는지, 카드를 두 번 눌러 날아간 뒤 도착하면 눈 위치가 원점으로 돌아오는지, 지나온 길의 첫 칸을 누르면 처음 용어로 돌아오는지
- 4개 계층도 모두 통과: 찾기 459/459, 날아가기와 돌아가기 통과, 오류 0개
- 움직임 줄이기 설정을 흉내 내어 다시 검사함 (`llm-app.html`, `web-api-backend.html`): 날지 않고 바로 바뀌고, 오류 0개
- 이 검사는 실제 시간으로 도는 headless Edge를 DevTools protocol로 조종해서 함. 가상 시간(`--virtual-time-budget`)으로 돌리면 화면 그리기 신호(`requestAnimationFrame`)가 드물게 와서 날아가기 animation이 끝나지 않음. 검사 script는 저장소에 넣지 않음
- 날아가는 도중, 도착한 뒤, 지나온 길과 검색 후보가 보이는 화면을 사진으로 확인함

## 폴더 구조

```
term-hierarchy-fpv/
├── README.md        # 이 설계와 진행 상황
├── tools/
│   └── extract.mjs  # term-hierarchy HTML에서 데이터를 뽑는 script (M0)
├── data/            # 계층도별 JSON과 index.json (M0)
├── index.html       # 1인칭 보기, GitHub Pages판 (M1, M2)
├── dist/            # claude.ai 아티팩트판 HTML (M4, 예정)
└── results/         # 효과 측정 결과 카드 (M5, 예정)
```

## 알려진 위험

- 위치에 뜻이 없는 3D는 장식일 뿐이고 평면보다 읽기 나쁨. 방향 문법이 이 위험을 막는 장치임
- 이웃이 많은 용어는 한 방향에 몰림. 가장 많은 곳은 `web-api-backend.html`의 request 앞쪽 38개. 5개 제한, 「더 보기」, 한 쪽 13개씩 넘기기로 막음. 1400×900 화면에서 펼친 쪽이 위아래 막대에 가리지 않는 것을 확인함. 이보다 작은 화면에서는 가릴 수 있음
- 자동 밑줄 규칙이 term-hierarchy와 어긋나는 위험은 M0에서 페이지 자신의 코드를 실행하는 방식으로 막음. 대신 페이지 script의 구조(전체를 감싼 함수, 「선 범례」 주석, `defHTML()` 같은 함수 이름)가 바뀌면 `extract.mjs`가 오류로 멈춤. 그때 `extract.mjs`를 맞춰 고침
- term-hierarchy 데이터가 바뀌면 JSON을 다시 뽑아야 함. 원본 commit hash로 어긋남을 찾음

## 출처

- [Ware와 Franck 1996 (UNH 저장소)](https://scholars.unh.edu/ccom/939)
- [Krokos 외 2018 (Springer)](https://link.springer.com/article/10.1007%2Fs10055-018-0346-3), [UMD 보도자료](https://www.umiacs.umd.edu/about-us/news/people-recall-information-better-through-virtual-reality-says-new-umd-study)
- [Munzner 경험칙 slide](https://cs.ubc.ca/~tmm/talks/vad/VAD-rules.pdf)
- 방향마다 관계의 뜻을 주는 배치의 선례: [TheBrain 도움말](https://help.thebrain.com/androidphone/thoughtrelationships.html)
- [MDN Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API)
