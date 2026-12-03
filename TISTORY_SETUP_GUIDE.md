# 🚀 Tistory 5개 블로그 자동 발행 시스템

## 📋 개요

**Claude 4.5** + **Gemini 3.8 Flash** (Fallback) + **OpenAI 이미지** 를 사용해서  
5개 Tistory 블로그에 **한국 고검색량 주제**의 글을 자동으로 발행합니다.

```
일주일에 20개 글 자동 발행 (블로그당 4개씩)
│
├─ Claude 4.5 → 콘텐츠 생성
├─ OpenAI DALL-E → 1536x1024 이미지
├─ WordPress → 이미지 호스팅
└─ Tistory → 자동 발행
```

---

## ⚙️ 필수 설정

### 1️⃣ API 키 준비

```bash
# 환경 변수 설정 (Windows PowerShell)
$env:CLAUDE_API_KEY = "sk-ant-..."
$env:GEMINI_API_KEY = "AIza..."
$env:OPENAI_API_KEY = "sk-proj-..."
```

또는 `.env` 파일:

```
CLAUDE_API_KEY=sk-ant-...
GEMINI_API_KEY=AIza...
OPENAI_API_KEY=sk-proj-...
```

### 2️⃣ WordPress 설정 (이미지 호스팅)

```
- 사이트 URL: https://your-wordpress.com
- 사용자명: your_username
- 응용 프로그램 비밀번호: xxxx xxxx xxxx xxxx
  (WordPress 관리 > 사용자 > 응용 프로그램 비밀번호)
```

### 3️⃣ Tistory 5개 블로그 URL

현재 등록된 블로그:

| # | 이름 | URL |
|---|------|-----|
| 1️⃣ | 한국보험정보 | https://k-insight-vietnam.tistory.com |
| 2️⃣ | 한국생활정보 | https://life-korea.tistory.com |
| 3️⃣ | 한국건강정보 | https://health-korea.tistory.com |
| 4️⃣ | 한국부동산금융정보 | https://realestate-korea.tistory.com |
| 5️⃣ | 한국여행정보 | https://travel-korea.tistory.com |

---

## 📦 설치

### Node.js 필요

```bash
# Node 버전 확인
node --version  # v18 이상 권장

# Playwright 설치
npm install playwright
```

---

## 🎯 사용 방법

### 방법 1️⃣: 자동 콘텐츠 생성 + 발행 (전체 자동)

```bash
node tistory-auto-publisher.js
```

**하는 일:**
1. Claude 4.5로 각 블로그별 콘텐츠 생성
2. 블로그마다 5개 주제 선택 → 5개 글 작성
3. OpenAI로 각 글의 이미지 생성
4. WordPress에 이미지 업로드
5. Tistory 발행 준비 (Playwright 대기)

### 방법 2️⃣: 수동 발행 (UI 자동화)

```bash
node tistory-auto-publish-playwright.js
```

**특징:**
- 브라우저 화면으로 발행 과정 확인 가능
- CAPTCHA 나타나면 사용자가 직접 처리
- 각 블로그 사이에 자동 지연

### 방법 3️⃣: 커스텀 콘텐츠로 발행

```javascript
const { TistoryAutoPublisher } = require('./tistory-auto-publish-playwright');

const publisher = new TistoryAutoPublisher(config);
await publisher.init();
await publisher.login();

// 커스텀 글 발행
await publisher.publishPost(
  { name: '한국보험정보', url: 'https://k-insight-vietnam.tistory.com' },
  '2026년 의료비 지원 가이드',
  '<h2>의료비 지원...</h2>',
  'https://your-image-url.jpg',
  ['의료비', '지원', '2026']
);
```

---

## 🔧 설정 커스터마이징

### `tistory-auto-publisher.js`에서 블로그 추가

```javascript
const CONFIG = {
  blogs: [
    {
      name: '새로운블로그',
      url: 'https://newblog.tistory.com',
      blogId: 'newblog',
      category: '카테고리명',
      topics: [
        '주제1', '주제2', '주제3'
      ]
    }
  ]
};
```

### 발행 일정 변경

```javascript
schedule: {
  postPerWeek: 20,      // 주당 글 개수
  postPerBlog: 4,       // 블로그당 글 개수
  randomDelayMin: 1,    // 최소 지연 (분)
  randomDelayMax: 5     // 최대 지연 (분)
}
```

---

## 📊 작동 방식

### 콘텐츠 생성 플로우

```
사용자 선택: 블로그 + 주제
       ↓
Claude 4.5로 콘텐츠 생성 요청
       ↓
실패? → Gemini 3.8 Flash로 재시도 ✅ Fallback
       ↓
Claude 콘텐츠에서 추출:
  - 제목 (40자 이내)
  - 이미지 프롬프트 (100자 이내)
  - 본문 (1,500-2,000자)
  - 태그 (5-7개)
       ↓
OpenAI로 이미지 생성
       ↓
WordPress에 업로드
       ↓
Tistory에 발행
```

### 블로그별 주제 예시

**한국보험정보**
- 국민연금, 건강보험, 자동차보험, 실손보험, 암보험

**한국생활정보**
- 생활비절약, 집정리, 요리팁, 세탁법, 청소법

**한국건강정보**
- 비타민, 영양소, 운동법, 다이어트, 수면

**한국부동산금융정보**
- 전세사기, 월세계약, 주택대출, 금리비교, 부동산세금

**한국여행정보**
- 명소추천, 맛집정보, 계절여행, 제주도, 경주

---

## 🚨 주의사항

### 1. CAPTCHA 처리

Tistory에서 CAPTCHA가 나타나면:
- 브라우저에서 직접 푼 후 발행 버튼 클릭
- 또는 2번 "비공개 저장" → 나중에 수동으로 공개

### 2. API 사용량 제한

```
Claude 4.5: 요청 제한 있음 (Fallback: Gemini)
OpenAI: $0.04 ~ $0.10 / 이미지
Gemini: 일일 요청 제한
```

### 3. 발행 속도 조절

CAPTCHA를 피하려면 발행 간격을 늘리세요:

```javascript
randomDelayMin: 2,  // 2분
randomDelayMax: 10  // 10분
```

---

## 📝 콘텐츠 품질 보장

### SEO 최적화

- ✅ 한국 고검색량 키워드 포함
- ✅ 제목에 연도/숫자 (예: 2026)
- ✅ 본문에 구체적인 통계/수치
- ✅ 5-7개 관련 태그
- ✅ 1500-2000자 충분한 길이

### 이미지 품질

- OpenAI DALL-E: HD 품질
- 해상도: 1536x1024 (블로그 최적화)
- 주제별 커스텀 생성

---

## 📈 수익 예상

### Google AdSense 기준

```
방문자 → 광고 클릭 → 수익

월 목표:
- 5개 블로그 × 20개 글/주 × 4주 = 400개 글
- 400개 글 × 100 조회 = 40,000 조회
- 40,000 조회 × $5 CPM = $200/월

(실제는 주제/트래픽에 따라 다름)
```

---

## 🆘 트러블슈팅

### Q: Claude 오류 발생

**A:** Fallback이 자동으로 Gemini로 전환합니다

```javascript
try {
  // Claude 시도
} catch {
  // Gemini로 자동 전환 ✅
}
```

### Q: 이미지가 안 올라옴

**A:** WordPress 설정 확인

```bash
# 1. 사용자명, 응용 프로그램 비밀번호 확인
# 2. WordPress REST API 활성화
# 3. 미디어 폴더 권한 확인
```

### Q: Tistory 로그인 안됨

**A:** 카카오 계정 로그인 대기 (1분 이상)

```javascript
// 브라우저 창에서 직접 로그인하세요
// 자동 대기: 60초
await this.page.waitForURL('https://www.tistory.com/**', { timeout: 60000 });
```

---

## 📞 지원

**파일:**
- `tistory-auto-publisher.js` - 메인 자동화
- `tistory-auto-publish-playwright.js` - Playwright 버전
- `TISTORY_SETUP_GUIDE.md` - 이 파일

**GitHub:**
https://github.com/huh0303-cmyk/london-web-publisher

---

## ✅ 체크리스트

발행 전 확인사항:

- [ ] Claude API 키 설정
- [ ] Gemini API 키 설정
- [ ] OpenAI API 키 설정
- [ ] WordPress 접속 정보 설정
- [ ] 5개 Tistory 블로그 URL 확인
- [ ] Node.js 설치
- [ ] Playwright 설치
- [ ] 첫 로그인 테스트 완료
- [ ] 블로그 한 개로 테스트 발행 완료
- [ ] 광고 설정 (Google AdSense 연결)

---

**🎉 준비 완료! 이제 자동 발행을 시작하세요!**

```bash
node tistory-auto-publisher.js
```
