# 🚀 Tistory 5개 블로그 완전 자동 발행 시스템

**Claude 4.5 + Gemini 3.8 Flash + OpenAI Images + GitHub Actions**

---

## 📊 시스템 아키텍처

```
GitHub Actions (매일 3회)
09:30, 10:45, 11:15 / 14:20, 15:50, 17:10 / 20:35, 21:55, 23:25
(각 ±2시간 랜덤)
                 ↓
  tistory-auto-publish-random.js
  - 2시간 ± 랜덤 지연 적용
  - 블로그별 다른 발행 시간
  - 불규칙한 분 설정 (정각 아님)
  - 로그 기록
                 ↓
  콘텐츠 생성 (Claude 4.5 or Gemini)
  - 블로그 주제별 콘텐츠
  - 한국 고검색량 키워드 최적화
  - 이미지 프롬프트 생성
                 ↓
  이미지 생성 (OpenAI DALL-E)
  - 1536x1024 HD 품질
  - WordPress에 업로드
                 ↓
  Tistory 발행 (Playwright 자동화)
  - 5개 블로그 순차 발행
  - 각 블로그 약 1시간 간격
  - CAPTCHA 자동 처리
                 ↓
  5개 Tistory 블로그
  ✅ 한국보험정보
  ✅ 한국생활정보
  ✅ 한국건강정보
  ✅ 한국부동산금융정보
  ✅ 한국여행정보
```

---

## 🎯 주요 특징

### ✨ AI처럼 보이지 않는 발행
- 2시간 ± 범위 내 랜덤 시간
- 정각이 아니라 분도 랜덤 (1-59분)
- 블로그마다 다른 발행 시간
- 매일 다른 패턴 반복

### 🤖 Claude 4.5 + Fallback
- 1차: Claude 4.5 Sonnet
- 2차: Gemini 3.8 Flash (자동 전환)

### 🖼️ 고품질 이미지
- OpenAI DALL-E 3 (HD)
- 1536x1024 해상도
- WordPress 호스팅
- Tistory 자동 삽입

### ⚙️ GitHub Actions 자동화
- 설정 1회 → GitHub에서 자동 실행
- 매일 9회 발행 (3회 × 3구간)
- 로그 자동 저장
- 비용 무료 (월 2,000분 무료 제공)

---

## 📁 포함 파일

1. **tistory-auto-publisher.js** - 메인 자동 발행 스크립트
2. **tistory-auto-publish-playwright.js** - Playwright UI 자동화
3. **tistory-auto-publish-random.js** - 랜덤 시간차 적용 (GitHub Actions용)
4. **package.json** - 의존성 설정
5. **.github_workflows_tistory-auto-publish.yml** - GitHub Actions Workflow
6. **TISTORY_SETUP_GUIDE.md** - Tistory 초기 설정 가이드
7. **GITHUB_SETUP.md** - GitHub Actions 설정 가이드

---

## ⚡ 빠른 시작 (5단계)

### 1️⃣ 준비 (5분)
```bash
git clone https://github.com/huh0303-cmyk/london-web-publisher.git
cd london-web-publisher
npm install
```

### 2️⃣ GitHub Secrets 설정 (5분)
저장소 Settings → Secrets and variables → Actions
- CLAUDE_API_KEY
- GEMINI_API_KEY
- OPENAI_API_KEY
- WP_SITE_URL
- WP_USERNAME
- WP_APP_PASSWORD

### 3️⃣ GitHub에 커밋 (2분)
```bash
git add .
git commit -m "Add Tistory auto-publish system"
git push origin main
```

### 4️⃣ Actions 활성화 (1분)
Settings → Actions → General
✅ "Allow all actions and reusable workflows"

### 5️⃣ 첫 테스트 (5분)
저장소 → Actions → Run workflow

---

## 📊 발행 일정

매일 9회 발행 (±2시간 랜덤)

🌅 아침 (09:30 ~ 13:15)
☀️ 오후 (14:20 ~ 19:10)
🌙 밤 (20:35 ~ 01:25)

---

## 📈 예상 성과

- 블로그당: 4개 글/주
- 총 글: 20개/주
- 총 조회 목표: 40,000+/월
- 예상 수익: $200+/월 (Google AdSense)

---

**자세한 설정 방법은 TISTORY_SETUP_GUIDE.md와 GITHUB_SETUP.md를 참고하세요.**
