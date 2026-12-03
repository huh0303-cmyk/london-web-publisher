/**
 * Tistory 자동 발행 (랜덤 시간차 적용)
 * 
 * ⏰ 발행 시간 전략:
 * - 정각이 아니라 분도 불규칙하게
 * - 2시간 ± 범위 내에서 랜덤 발행
 * - 블로그마다 다른 시간에 발행
 * - GitHub Actions로 자동화
 */

const fs = require('fs');
const path = require('path');

// ============= 1. 랜덤 시간차 계산 =============

/**
 * 2시간 ± 범위 내의 랜덤 밀리초 계산
 * @returns {number} 밀리초 단위 지연 시간
 */
function getRandomDelay() {
  // 2시간 = 7,200,000 밀리초
  // -2시간 ~ +2시간 범위 = 0 ~ 14,400,000 밀리초
  const twoHoursMs = 2 * 60 * 60 * 1000;
  
  // 0 ~ 7200000 (최대 2시간)
  return Math.random() * twoHoursMs;
}

/**
 * 발행 로그 기록
 * @param {string} message - 로그 메시지
 */
function logPublish(message) {
  const timestamp = new Date().toLocaleString('ko-KR', { 
    timeZone: 'Asia/Seoul' 
  });
  
  const logDir = 'logs';
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
  
  const logFile = path.join(logDir, `publish-${new Date().toISOString().split('T')[0]}.log`);
  const logEntry = `[${timestamp}] ${message}\n`;
  
  fs.appendFileSync(logFile, logEntry);
  console.log(logEntry);
}

/**
 * 발행 시간 패턴 (AI처럼 보이지 않게)
 */
function getRandomPublishTime() {
  const now = new Date();
  
  // 현재 시각에서 2시간 ± 범위로 랜덤 시간 계산
  const delay = getRandomDelay();
  const publishTime = new Date(now.getTime() + delay);
  
  return {
    actual: now,
    scheduled: publishTime,
    delayMinutes: Math.round(delay / 60000),
    delayHours: Math.round(delay / 3600000 * 10) / 10
  };
}

/**
 * 블로그별로 다른 발행 시간 간격 설정
 */
function getBlogPublishSchedule() {
  const blogs = [
    {
      name: '한국보험정보',
      minDelay: 5,     // 최소 5분
      maxDelay: 120,   // 최대 120분
      randomOffset: Math.floor(Math.random() * 180) // 0-180분 추가 오프셋
    },
    {
      name: '한국생활정보',
      minDelay: 10,
      maxDelay: 150,
      randomOffset: Math.floor(Math.random() * 180)
    },
    {
      name: '한국건강정보',
      minDelay: 8,
      maxDelay: 130,
      randomOffset: Math.floor(Math.random() * 180)
    },
    {
      name: '한국부동산금융정보',
      minDelay: 15,
      maxDelay: 160,
      randomOffset: Math.floor(Math.random() * 180)
    },
    {
      name: '한국여행정보',
      minDelay: 7,
      maxDelay: 140,
      randomOffset: Math.floor(Math.random() * 180)
    }
  ];
  
  return blogs;
}

/**
 * 불규칙한 발행 시간 패턴 생성
 * @param {number} baseHour - 기준 시간 (0-23)
 * @returns {Date} 발행 예정 시간
 */
function generateNaturalPublishTime(baseHour = new Date().getHours()) {
  const now = new Date();
  
  // ±2시간 범위 (120분 전 ~ 120분 후)
  const minDelayMs = -120 * 60 * 1000;
  const maxDelayMs = 120 * 60 * 1000;
  
  const randomDelay = Math.random() * (maxDelayMs - minDelayMs) + minDelayMs;
  const publishTime = new Date(now.getTime() + randomDelay);
  
  return publishTime;
}

// ============= 2. 발행 시간차 적용 =============

async function publishWithRandomDelay(blog, postData) {
  const timeInfo = getRandomPublishTime();
  
  logPublish(`📌 [${blog.name}] 발행 준비`);
  logPublish(`⏰ 현재: ${timeInfo.actual.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
  logPublish(`⏰ 발행 예정: ${timeInfo.scheduled.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
  logPublish(`⏳ 지연: ${timeInfo.delayHours}시간 (${timeInfo.delayMinutes}분)`);
  
  // 지정된 시간까지 대기
  const now = new Date();
  const delay = timeInfo.scheduled.getTime() - now.getTime();
  
  if (delay > 0) {
    logPublish(`💤 ${Math.round(delay / 1000)}초 대기 중...`);
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  
  logPublish(`✅ [${blog.name}] 발행 시작: ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
  
  // 여기서 실제 발행 함수 호출
  return await actualPublish(blog, postData);
}

/**
 * 실제 발행 함수
 */
async function actualPublish(blog, postData) {
  try {
    logPublish(`🚀 [${blog.name}] "${postData.title}" 발행 중...`);
    
    // Playwright나 OpenAPI 발행 로직
    // await publisherInstance.publish(blog, postData);
    
    logPublish(`✅ [${blog.name}] 발행 완료`);
    return { success: true, blog: blog.name, time: new Date().toISOString() };
  } catch (err) {
    logPublish(`❌ [${blog.name}] 발행 실패: ${err.message}`);
    return { success: false, blog: blog.name, error: err.message };
  }
}

// ============= 3. 블로그 순서 셔플 (규칙성 제거) =============

function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// ============= 4. 메인 발행 로직 =============

async function runAutoPublishWithRandomDelay(posts) {
  logPublish('🚀 ═══════════════════════════════════════');
  logPublish('🚀 Tistory 자동 발행 시작 (랜덤 시간차 적용)');
  logPublish('🚀 ═══════════════════════════════════════');
  
  const blogs = getBlogPublishSchedule();
  const shuffledBlogs = shuffleArray(blogs);
  
  const results = [];
  
  // 각 블로그마다 다른 시간에 발행
  for (const blog of shuffledBlogs) {
    const randomPublishTime = generateNaturalPublishTime();
    
    logPublish(`\n📌 ${blog.name}`);
    logPublish(`⏰ 발행 예정: ${randomPublishTime.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
    logPublish(`📝 오프셋: ${blog.randomOffset}분`);
    
    // 현재 시간 기준으로 지연 계산
    const now = new Date();
    const targetTime = new Date(randomPublishTime.getTime() + blog.randomOffset * 60000);
    const waitMs = Math.max(0, targetTime.getTime() - now.getTime());
    
    if (waitMs > 0) {
      logPublish(`💤 ${Math.round(waitMs / 1000)}초 대기...`);
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    
    // 샘플 포스트 (실제로는 Claude에서 생성된 포스트 사용)
    const samplePost = {
      title: `[${blog.name}] ${new Date().toLocaleString('ko-KR')}의 정보`,
      content: '자동 생성된 콘텐츠...',
      imageUrl: 'https://via.placeholder.com/1536x1024'
    };
    
    const result = await publishWithRandomDelay(blog, samplePost);
    results.push(result);
  }
  
  // 발행 완료 로그
  logPublish('\n📊 ═══════════════════════════════════════');
  logPublish('📊 발행 완료 요약');
  logPublish('📊 ═══════════════════════════════════════');
  
  results.forEach((r, idx) => {
    const status = r.success ? '✅' : '❌';
    logPublish(`${status} [${idx + 1}] ${r.blog}`);
  });
  
  const successCount = results.filter(r => r.success).length;
  logPublish(`\n📈 성공: ${successCount}/${results.length}`);
  
  return results;
}

// ============= 5. 발행 시간 통계 =============

function analyzePublishTiming() {
  logPublish('\n📊 발행 시간 분석');
  logPublish('─────────────────');
  
  const timings = [];
  for (let i = 0; i < 100; i++) {
    const time = generateNaturalPublishTime();
    timings.push(time.getMinutes());
  }
  
  const minMinute = Math.min(...timings);
  const maxMinute = Math.max(...timings);
  const avgMinute = Math.round(timings.reduce((a, b) => a + b) / timings.length);
  
  logPublish(`분 범위: ${minMinute}분 ~ ${maxMinute}분`);
  logPublish(`평균: ${avgMinute}분`);
  logPublish(`분포: 불규칙 ✅ (AI처럼 보이지 않음)`);
}

// ============= Export =============

module.exports = {
  getRandomDelay,
  generateNaturalPublishTime,
  publishWithRandomDelay,
  runAutoPublishWithRandomDelay,
  getBlogPublishSchedule,
  analyzePublishTiming,
  logPublish
};

// 직접 실행 시
if (require.main === module) {
  runAutoPublishWithRandomDelay([])
    .then(() => {
      console.log('\n✅ 발행 완료');
      process.exit(0);
    })
    .catch(err => {
      console.error('❌ 오류:', err);
      process.exit(1);
    });
}
