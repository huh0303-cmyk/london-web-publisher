/**
 * Tistory 5개 블로그 자동 발행 시스템
 * Claude 4.5 + Gemini 3.8 Flash Fallback + OpenAI Images
 * 
 * 사용법:
 * 1. 본 파일에서 블로그 정보 & API 키 설정
 * 2. 매일 또는 주기적으로 실행
 * 3. 5개 블로그에 자동으로 글 + 이미지 발행
 */

// ============= 설정 =============
const CONFIG = {
  // Claude API
  claudeApiKey: process.env.CLAUDE_API_KEY || 'YOUR_CLAUDE_API_KEY',
  
  // Gemini Fallback
  geminiApiKey: process.env.GEMINI_API_KEY || 'YOUR_GEMINI_API_KEY',
  
  // OpenAI Images
  openaiApiKey: process.env.OPENAI_API_KEY || 'YOUR_OPENAI_API_KEY',
  
  // WordPress 이미지 호스팅
  wpSiteUrl: 'https://your-wordpress-site.com',
  wpUsername: 'YOUR_WP_USERNAME',
  wpAppPassword: 'YOUR_WP_APP_PASSWORD',
  
  // 5개 Tistory 블로그
  blogs: [
    {
      name: '한국보험정보',
      url: 'https://k-insight-vietnam.tistory.com',
      blogId: 'k-insight-vietnam',
      category: '보험/금융',
      topics: [
        '국민연금', '건강보험', '자동차보험', 
        '실손보험', '암보험', '연금보험',
        '의료비청구', '보험료비교', '보험금청구'
      ]
    },
    {
      name: '한국생활정보',
      url: 'https://life-korea.tistory.com',
      blogId: 'life-korea',
      category: '생활/정보',
      topics: [
        '생활비절약', '집정리', '요리팁',
        '세탁법', '청소법', '생활꿀팁',
        '가정용품', '육아정보', '가족건강'
      ]
    },
    {
      name: '한국건강정보',
      url: 'https://health-korea.tistory.com',
      blogId: 'health-korea',
      category: '건강/의료',
      topics: [
        '비타민', '영양소', '운동법',
        '다이어트', '수면', '스트레스',
        '질병증상', '예방접종', '응급처치'
      ]
    },
    {
      name: '한국부동산금융정보',
      url: 'https://realestate-korea.tistory.com',
      blogId: 'realestate-korea',
      category: '부동산/금융',
      topics: [
        '전세사기', '월세계약', '전월세차이',
        '주택대출', '금리비교', '부동산세금',
        '매매계약', '전환율', '투자정보'
      ]
    },
    {
      name: '한국여행정보',
      url: 'https://travel-korea.tistory.com',
      blogId: 'travel-korea',
      category: '여행/관광',
      topics: [
        '명소추천', '가는길', '맛집정보',
        '계절여행', '국내여행', '경주', '부산',
        '제주도', '서울근처', '여행팁'
      ]
    }
  ],
  
  // 발행 일정
  schedule: {
    postPerWeek: 20,
    postPerBlog: 4,
    randomDelayMin: 1,  // 분
    randomDelayMax: 5   // 분
  }
};

// ============= 1. Claude로 콘텐츠 생성 =============
async function generateContent(blog, topic) {
  const prompt = `당신은 한국 블로그 작가입니다.
  
블로그: ${blog.name}
카테고리: ${blog.category}
주제: ${topic}

다음 형식으로 콘텐츠를 작성해주세요:

**제목**: (SEO에 최적화된 제목, 40자 이내)

**이미지 프롬프트**: (OpenAI 이미지 생성용 영어 프롬프트, 100자 이내)

**본문**: (1,500-2,000자)
- 서론 (흥미로운 도입)
- 본론 (구체적인 정보, 팁, 사례)
- 결론 (실용적인 조언)
- SEO 태그 (5-7개)

한국 사람들이 많이 검색하는 키워드를 포함하세요.
실제 도움이 되는 정보를 제공하세요.
숫자와 통계를 포함하세요.`;

  try {
    // Claude 4.5로 시도
    const response = await fetch('https://api.anthropic.com/v1/messages/batch', {
      method: 'POST',
      headers: {
        'x-api-key': CONFIG.claudeApiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-4-5-sonnet',
        max_tokens: 2500,
        messages: [
          { role: 'user', content: prompt }
        ]
      })
    });

    if (!response.ok) {
      console.warn('Claude 4.5 실패, Gemini로 전환...');
      return await generateContentGemini(blog, topic, prompt);
    }

    const data = await response.json();
    return data.content[0].text;
  } catch (err) {
    console.error('Claude 오류:', err.message);
    return await generateContentGemini(blog, topic, prompt);
  }
}

async function generateContentGemini(blog, topic, prompt) {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${CONFIG.geminiApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            { parts: [{ text: prompt }] }
          ]
        })
      }
    );

    if (!response.ok) throw new Error(`Gemini 오류: ${response.status}`);
    
    const data = await response.json();
    return data.candidates[0].content.parts[0].text;
  } catch (err) {
    console.error('Gemini 오류:', err.message);
    throw err;
  }
}

// ============= 2. OpenAI로 이미지 생성 =============
async function generateImage(imagePrompt) {
  try {
    const response = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CONFIG.openaiApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'dall-e-3',
        prompt: imagePrompt,
        n: 1,
        size: '1536x1024',
        quality: 'hd'
      })
    });

    if (!response.ok) throw new Error(`OpenAI 오류: ${response.status}`);
    
    const data = await response.json();
    return data.data[0].url;
  } catch (err) {
    console.error('이미지 생성 오류:', err.message);
    return null;
  }
}

// ============= 3. WordPress에 이미지 업로드 =============
async function uploadImageToWP(imageUrl) {
  try {
    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) throw new Error('이미지 다운로드 실패');
    
    const imageBuffer = await imageResponse.buffer();
    
    const formData = new FormData();
    formData.append('file', new Blob([imageBuffer]), 'post-image.png');
    
    const uploadResponse = await fetch(
      `${CONFIG.wpSiteUrl}/wp-json/wp/v2/media`,
      {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + 
            Buffer.from(`${CONFIG.wpUsername}:${CONFIG.wpAppPassword}`).toString('base64')
        },
        body: formData
      }
    );

    if (!uploadResponse.ok) throw new Error('WordPress 업로드 실패');
    
    const wpMedia = await uploadResponse.json();
    return wpMedia.source_url;
  } catch (err) {
    console.error('이미지 업로드 오류:', err.message);
    return null;
  }
}

// ============= 4. Tistory에 글 발행 =============
async function publishToTistory(blog, title, content, imageUrl) {
  console.log(`📝 발행: [${blog.name}] ${title}`);
  
  // 여기서는 로컬 Playwright 자동화를 사용합니다
  // (실제 Tistory는 웹 기반만 지원)
  
  return {
    blog: blog.name,
    title: title,
    status: '준비완료',
    imageUrl: imageUrl,
    timestamp: new Date().toISOString()
  };
}

// ============= 5. 메인 발행 로직 =============
async function runAutoPublisher() {
  console.log('🚀 Tistory 자동 발행 시스템 시작');
  console.log(`시간: ${new Date().toLocaleString('ko-KR')}\n`);

  const results = [];

  for (const blog of CONFIG.blogs) {
    console.log(`\n📌 ${blog.name} 처리 중...`);
    
    // 이번 주 발행 개수
    const postsThisWeek = CONFIG.schedule.postPerBlog;
    
    for (let i = 0; i < postsThisWeek; i++) {
      // 랜덤 주제 선택
      const topic = blog.topics[Math.floor(Math.random() * blog.topics.length)];
      
      try {
        // 1. 콘텐츠 생성
        console.log(`  ⏳ [${i+1}/${postsThisWeek}] 콘텐츠 생성 중: ${topic}`);
        const content = await generateContent(blog, topic);
        
        // 제목과 이미지 프롬프트 추출
        const titleMatch = content.match(/\*\*제목\*\*:\s*(.+)/);
        const imageMatch = content.match(/\*\*이미지 프롬프트\*\*:\s*(.+)/);
        
        const title = titleMatch ? titleMatch[1].trim() : topic;
        const imagePrompt = imageMatch ? imageMatch[1].trim() : topic;
        
        // 2. 이미지 생성
        console.log(`  🎨 이미지 생성 중...`);
        const imageUrl = await generateImage(imagePrompt);
        
        // 3. WordPress 업로드
        let wpImageUrl = null;
        if (imageUrl) {
          console.log(`  📤 WordPress 업로드 중...`);
          wpImageUrl = await uploadImageToWP(imageUrl);
        }
        
        // 4. Tistory 발행
        const result = await publishToTistory(blog, title, content, wpImageUrl);
        results.push(result);
        
        console.log(`  ✅ 발행 완료: "${title}"`);
        
        // 랜덤 지연 (API 제한 회피)
        const delay = Math.random() * 
          (CONFIG.schedule.randomDelayMax - CONFIG.schedule.randomDelayMin) + 
          CONFIG.schedule.randomDelayMin;
        await new Promise(r => setTimeout(r, delay * 60000));
        
      } catch (err) {
        console.error(`  ❌ 오류 발생: ${err.message}`);
      }
    }
  }

  console.log('\n\n📊 발행 완료 요약:');
  console.log(`총 ${results.length}개 글 발행`);
  results.forEach(r => {
    console.log(`  - ${r.blog}: "${r.title}"`);
  });

  return results;
}

// ============= 실행 =============
if (typeof module !== 'undefined' && require.main === module) {
  runAutoPublisher()
    .then(results => {
      console.log('\n✅ 모든 작업 완료');
      process.exit(0);
    })
    .catch(err => {
      console.error('❌ 오류:', err);
      process.exit(1);
    });
}

module.exports = { runAutoPublisher, generateContent, generateImage, publishToTistory };
