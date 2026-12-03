# 🚀 GitHub Actions로 Tistory 자동 발행 설정

## 📋 개요

**GitHub Actions**를 사용해서 Tistory 5개 블로그에 **자동으로 불규칙한 시간에** 글을 발행합니다.

```
GitHub Actions (Cron 스케줄)
        ↓
매일 여러 번 트리거
        ↓
각 발행마다 ±2시간 랜덤 지연
        ↓
정각이 아닌 불규칙한 시간에 발행 ✅
        ↓
AI처럼 보이지 않음
```

---

## 🔧 GitHub 설정 단계

### 1️⃣ 저장소 준비

```bash
# london-web-publisher 저장소에서
git clone https://github.com/huh0303-cmyk/london-web-publisher.git
cd london-web-publisher

# .github/workflows 폴더 생성
mkdir -p .github/workflows

# Workflow 파일 추가
cp tistory-auto-publish.yml .github/workflows/
```

### 2️⃣ GitHub Secrets 설정

**경로:** Settings → Secrets and variables → Actions → New repository secret

**필수 설정 항목:**

| Secret 이름 | 값 | 예시 |
|----------|-----|------|
| `CLAUDE_API_KEY` | Claude API 키 | `sk-ant-...` |
| `GEMINI_API_KEY` | Gemini API 키 | `AIza...` |
| `OPENAI_API_KEY` | OpenAI API 키 | `sk-proj-...` |
| `WP_SITE_URL` | WordPress 사이트 URL | `https://yoursite.com` |
| `WP_USERNAME` | WordPress 사용자명 | `admin` |
| `WP_APP_PASSWORD` | WordPress 응용 프로그램 비밀번호 | `xxxx xxxx xxxx xxxx` |

#### 각 항목 설정하는 방법

**A. Claude API 키 발급**
```
https://console.anthropic.com → API Keys → Create Key
```

**B. Gemini API 키 발급**
```
https://ai.google.dev → API Keys → Create API Key
```

**C. OpenAI API 키 발급**
```
https://platform.openai.com/api-keys → Create new secret key
```

**D. WordPress 응용 프로그램 비밀번호**
```
WordPress 관리자 로그인
→ 사용자 → 프로필
→ 응용 프로그램 비밀번호
→ 새 응용 프로그램 비밀번호 생성
```

### 3️⃣ Workflow 파일 커밋

```bash
git add .github/workflows/tistory-auto-publish.yml
git commit -m "Add Tistory auto-publish workflow"
git push origin main
```

---

## ⏰ 발행 스케줄 (불규칙한 시간)

### 기본 발행 패턴

```
3회/일 발행 (각 ±2시간 랜덤)

📍 아침 발행: 09:30, 10:45, 11:15
   실제: 07:30 ~ 13:15 사이 랜덤

📍 오후 발행: 14:20, 15:50, 17:10  
   실제: 12:20 ~ 19:10 사이 랜덤

📍 밤 발행: 20:35, 21:55, 23:25
   실제: 18:35 ~ 01:25 사이 랜덤
```

### 커스터마이징 (Cron 스케줄)

**`.github/workflows/tistory-auto-publish.yml`의 `schedule` 수정:**

```yaml
schedule:
  # 형식: cron 'MM HH * * *' (UTC 기준)
  # MM = 분, HH = 시간
  
  - cron: '30 9 * * *'   # 09:30 발행
  - cron: '45 10 * * *'  # 10:45 발행
  - cron: '15 11 * * *'  # 11:15 발행
```

**한국 시간으로 설정하려면 (UTC+9):**

```yaml
schedule:
  # 한국 아침 09:00 = UTC 00:00
  - cron: '30 0 * * *'   # 한국 09:30
  - cron: '45 1 * * *'   # 한국 10:45
```

---

## 🎲 랜덤 지연 작동 원리

### 각 발행마다 적용되는 로직

```javascript
// tistory-auto-publish-random.js

1️⃣ GitHub Actions 트리거 (예: 10:00)
   ↓
2️⃣ 2시간 ± 범위 계산 (08:00 ~ 12:00)
   ↓
3️⃣ 그 사이에서 랜덤 시간 선택 (예: 10:34)
   ↓
4️⃣ 랜덤 분 추가 (정각 아님)
   ↓
5️⃣ 대기 후 발행
   ↓
6️⃣ 로그 기록
```

### 불규칙성 보장

✅ **정각이 아님**
```
❌ 10:00, 11:00, 12:00
✅ 10:34, 10:47, 11:12
```

✅ **블로그마다 다른 시간**
```
1️⃣ 한국보험정보: 10:34
2️⃣ 한국생활정보: 10:47
3️⃣ 한국건강정보: 11:12
4️⃣ 한국부동산정보: 11:03
5️⃣ 한국여행정보: 11:28
```

✅ **매일 다른 패턴**
```
Day 1: 08:45, 10:12, 11:56
Day 2: 09:03, 10:34, 11:22
Day 3: 08:12, 10:47, 12:14
```

---

## 📊 모니터링

### GitHub Actions 실행 확인

```
저장소 → Actions → Tistory 자동 발행 (5개 블로그)
```

### 발행 로그 확인

**Workflow 실행 후 로그 다운로드:**

```
Artifacts → publish-log-{run_id} 다운로드
```

**로그 파일 형식:**

```
[2026-12-03 09:34:21] 📌 [한국보험정보] 발행 준비
[2026-12-03 09:34:22] ⏰ 현재: 2026-12-03 09:34:22
[2026-12-03 09:34:22] ⏰ 발행 예정: 2026-12-03 10:34:00
[2026-12-03 09:34:22] ⏳ 지연: 1.0시간 (60분)
[2026-12-03 10:34:00] ✅ [한국보험정보] 발행 시작
[2026-12-03 10:34:45] ✅ [한국보험정보] 발행 완료
```

---

## 🔄 발행 흐름 (상세)

### GitHub Actions 트리거

```mermaid
graph TD
    A["GitHub Cron 스케줄<br/>(09:30, 10:45, 11:15, ...)"]
    B["Actions 워크플로우 시작"]
    C["코드 다운로드"]
    D["환경 변수 로드<br/>(Secrets에서)"]
    E["2시간 ± 랜덤 지연"]
    F["Claude 콘텐츠 생성"]
    G["OpenAI 이미지 생성"]
    H["WordPress 업로드"]
    I["Tistory 발행<br/>(5개 블로그)"]
    J["로그 저장"]
    
    A → B → C → D → E → F → G → H → I → J
```

### 블로그별 발행 순서 (매번 다름)

```
실행 1회차:
  1️⃣ 한국여행정보
  2️⃣ 한국부동산정보
  3️⃣ 한국보험정보
  4️⃣ 한국건강정보
  5️⃣ 한국생활정보

실행 2회차 (셔플됨):
  1️⃣ 한국생활정보
  2️⃣ 한국여행정보
  3️⃣ 한국건강정보
  4️⃣ 한국보험정보
  5️⃣ 한국부동산정보
```

---

## 🚨 문제 해결

### Q: Workflow가 실행되지 않음

**A:** GitHub Actions 활성화 확인

```
Settings → Actions → General
→ Actions permissions: "Allow all actions and reusable workflows"
```

### Q: API 키 오류

**A:** Secrets 확인

```
Settings → Secrets and variables → Actions
→ 모든 Secret이 올바르게 설정되었나?
```

### Q: Tistory 로그인 실패

**A:** Playwright 타임아웃 증가

```yaml
# .github/workflows/tistory-auto-publish.yml
timeout-minutes: 60  # → 90으로 변경
```

### Q: 발행 시간이 항상 같음

**A:** 랜덤 로직 확인

```javascript
// tistory-auto-publish-random.js
const twoHoursMs = 2 * 60 * 60 * 1000;
const delay = Math.random() * twoHoursMs;
```

---

## 📈 성능 최적화

### 1️⃣ 병렬 발행 (선택사항)

```yaml
strategy:
  matrix:
    blog: 
      - '한국보험정보'
      - '한국생활정보'
      - '한국건강정보'
      - '한국부동산정보'
      - '한국여행정보'
```

### 2️⃣ 비용 절감

```
GitHub Actions: 무료 (매달 2,000분)
Claude API: 약 $3/백만 토큰
OpenAI: 약 $0.04-0.10/이미지
Gemini: 무료 (월 60회 요청)
```

### 3️⃣ 재시도 로직

```yaml
steps:
  - name: 발행 실행
    run: node tistory-auto-publisher.js
    continue-on-error: true
```

---

## ✅ 체크리스트

GitHub Actions 설정 완료:

- [ ] `.github/workflows/tistory-auto-publish.yml` 커밋
- [ ] `CLAUDE_API_KEY` Secret 설정
- [ ] `GEMINI_API_KEY` Secret 설정
- [ ] `OPENAI_API_KEY` Secret 설정
- [ ] `WP_SITE_URL` Secret 설정
- [ ] `WP_USERNAME` Secret 설정
- [ ] `WP_APP_PASSWORD` Secret 설정
- [ ] GitHub Actions 활성화 확인
- [ ] 첫 번째 Workflow 수동 실행 테스트 (Dispatch)
- [ ] 로그 파일 확인
- [ ] 첫 Tistory 블로그 발행 확인

---

## 🎯 다음 단계

1️⃣ **모니터링**: Actions 탭에서 실행 상황 확인

2️⃣ **로그 분석**: 발행 시간 패턴 분석

3️⃣ **트래픽 측정**: Google Analytics로 방문자 추적

4️⃣ **콘텐츠 개선**: 고성과 주제 집중

5️⃣ **수익화**: Google AdSense 최적화

---

**🎉 준비 완료! GitHub Actions로 자동 발행이 시작됩니다!**

```bash
git push origin main
# → GitHub Actions 자동 실행 시작
# → 매일 아침/오후/밤 불규칙한 시간에 발행
```
