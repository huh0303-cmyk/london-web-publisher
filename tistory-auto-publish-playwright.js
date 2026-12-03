/**
 * Tistory 5개 블로그 Playwright 자동 발행
 * 웹 UI를 통해 실제로 글을 쓰고 발행합니다
 */

const { chromium } = require('playwright');

class TistoryAutoPublisher {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.page = null;
  }

  async init() {
    this.browser = await chromium.launch({ headless: false });
    this.page = await this.browser.newPage();
  }

  async login() {
    console.log('🔐 Tistory 로그인...');
    await this.page.goto('https://www.tistory.com/auth/login');
    
    // 사용자가 직접 로그인하도록 대기
    console.log('💬 브라우저에서 카카오 로그인을 완료해주세요...');
    await this.page.waitForURL('https://www.tistory.com/**', { timeout: 60000 });
    console.log('✅ 로그인 완료\n');
  }

  /**
   * 각 블로그에 글 발행
   * @param {Object} blog - 블로그 정보
   * @param {string} title - 글 제목
   * @param {string} content - 글 내용 (HTML)
   * @param {string} imageUrl - 이미지 URL
   */
  async publishPost(blog, title, content, imageUrl, tags) {
    console.log(`\n📝 "${blog.name}"에 발행 시작: ${title}`);

    try {
      // 1. 쓰기 페이지로 이동
      const writeUrl = `${blog.url}/manage/newpost/`;
      await this.page.goto(writeUrl);
      await this.page.waitForLoadState('networkidle');

      // 2. 제목 입력
      await this.page.fill('input[name="title"]', title);
      console.log('  ✓ 제목 입력 완료');

      // 3. 본문 입력 (iframe 내부)
      const editorFrame = this.page.frameLocator('iframe[title="글 내용"]').first();
      const contentBox = editorFrame.locator('[role="textbox"]').first();
      await contentBox.fill(content);
      console.log('  ✓ 본문 입력 완료');

      // 4. 이미지 삽입 (만약 이미지가 있으면)
      if (imageUrl) {
        await this.insertImage(imageUrl);
      }

      // 5. 태그 입력
      if (tags && tags.length > 0) {
        const tagInput = await this.page.$('input[placeholder*="태그"]');
        if (tagInput) {
          await tagInput.fill(tags.join(','));
          console.log('  ✓ 태그 입력 완료');
        }
      }

      // 6. 공개로 설정 및 발행
      await this.publishButtonClick();
      console.log('  ✅ 글 발행 완료\n');

      return { success: true, title };
    } catch (err) {
      console.error(`  ❌ 발행 오류: ${err.message}`);
      return { success: false, title, error: err.message };
    }
  }

  /**
   * 이미지 삽입
   */
  async insertImage(imageUrl) {
    try {
      // 이미지 버튼 찾기
      const imageBtn = await this.page.$('button[aria-label*="이미지"]');
      if (imageBtn) {
        await imageBtn.click();
        await this.page.waitForTimeout(500);

        // URL로 이미지 삽입
        const urlInput = await this.page.$('input[placeholder*="URL"]');
        if (urlInput) {
          await urlInput.fill(imageUrl);
          const insertBtn = await this.page.$('button:has-text("삽입")');
          if (insertBtn) {
            await insertBtn.click();
            await this.page.waitForTimeout(1000);
            console.log('  ✓ 이미지 삽입 완료');
          }
        }
      }
    } catch (err) {
      console.warn('  ⚠️ 이미지 삽입 스킵:', err.message);
    }
  }

  /**
   * 발행 버튼 클릭
   */
  async publishButtonClick() {
    try {
      // 1. 공개 옵션 선택
      const publicBtn = await this.page.$('input[value="publish"]');
      if (publicBtn) {
        await publicBtn.click();
      }

      // 2. 발행 버튼 (공개)
      const publishBtn = await this.page.$('button:has-text("발행")');
      if (publishBtn) {
        await publishBtn.click();
        
        // CAPTCHA가 나타날 수 있으니 대기
        try {
          await this.page.waitForTimeout(2000);
          
          // CAPTCHA 감지 시 사용자에게 알림
          const captcha = await this.page.$('[class*="captcha"]');
          if (captcha) {
            console.log('  ⚠️ CAPTCHA 감지 - 브라우저에서 완료해주세요...');
            await this.page.waitForNavigation({ timeout: 30000 });
          }
        } catch (err) {
          // CAPTCHA 없으면 그대로 진행
        }
      }
    } catch (err) {
      throw new Error(`발행 버튼 클릭 실패: ${err.message}`);
    }
  }

  /**
   * 모든 블로그에 발행
   */
  async publishToAllBlogs(posts) {
    console.log('🚀 Tistory 5개 블로그 자동 발행 시작\n');

    const results = [];

    for (const blog of this.config.blogs) {
      console.log(`\n${'='.repeat(50)}`);
      console.log(`📌 ${blog.name} (${blog.url})`);
      console.log(`${'='.repeat(50)}`);

      // 각 블로그마다 발행할 글들
      for (const post of posts) {
        const result = await this.publishPost(
          blog,
          post.title,
          post.content,
          post.imageUrl,
          post.tags
        );
        results.push({ blog: blog.name, ...result });

        // 각 글 사이 지연 (Tistory 서버 부하 방지)
        const delay = Math.random() * 3 + 2; // 2-5초
        console.log(`⏳ ${delay.toFixed(1)}초 대기 중...`);
        await this.page.waitForTimeout(delay * 1000);
      }

      // 각 블로그 사이 더 긴 지연
      const blogDelay = Math.random() * 5 + 3; // 3-8초
      console.log(`\n⏳ 다음 블로그 준비: ${blogDelay.toFixed(1)}초 대기...`);
      await this.page.waitForTimeout(blogDelay * 1000);
    }

    console.log('\n\n📊 발행 완료 요약:');
    console.log(`${'='.repeat(50)}`);
    for (const result of results) {
      const status = result.success ? '✅' : '❌';
      console.log(`${status} [${result.blog}] ${result.title}`);
    }

    return results;
  }

  async close() {
    await this.browser.close();
  }
}

// ============= 사용 예시 =============
async function main() {
  const config = {
    blogs: [
      {
        name: '한국보험정보',
        url: 'https://k-insight-vietnam.tistory.com'
      },
      {
        name: '한국생활정보',
        url: 'https://life-korea.tistory.com'
      },
      {
        name: '한국건강정보',
        url: 'https://health-korea.tistory.com'
      },
      {
        name: '한국부동산금융정보',
        url: 'https://realestate-korea.tistory.com'
      },
      {
        name: '한국여행정보',
        url: 'https://travel-korea.tistory.com'
      }
    ]
  };

  // 발행할 글 샘플
  const samplePosts = [
    {
      title: '2026년 국민연금 기여금 대폭 인상! 월 얼마 더 내야 하나?',
      content: `
        <h2>2026년 국민연금 기여금 인상</h2>
        <p>많은 직장인과 자영업자들이 걱정하고 있는데, 정확하게 알아보겠습니다.</p>
        
        <h3>기여금률 변경</h3>
        <ul>
          <li>2024년: 9%</li>
          <li>2026년: 10.5% (1.5% 인상)</li>
        </ul>
        
        <h3>월 소득별 추정 증가액</h3>
        <ul>
          <li>300만원: +45,000원</li>
          <li>400만원: +60,000원</li>
          <li>500만원: +75,000원</li>
        </ul>
      `,
      imageUrl: 'https://via.placeholder.com/1536x1024?text=National+Pension+2026',
      tags: ['국민연금', '2026', '기여금', '직장인', '자영업자']
    }
  ];

  const publisher = new TistoryAutoPublisher(config);

  try {
    await publisher.init();
    await publisher.login();
    await publisher.publishToAllBlogs(samplePosts);
  } catch (err) {
    console.error('❌ 오류:', err);
  } finally {
    // await publisher.close(); // 작업 확인 후 수동으로 닫음
  }
}

// 실행
if (require.main === module) {
  main();
}

module.exports = { TistoryAutoPublisher };
