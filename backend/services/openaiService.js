const OpenAI = require('openai');
const Setting = require('../models/Setting');
const TokenUsage = require('../models/TokenUsage');

const REVIEW_TONES = {
  professional: 'formal and business-like',
  friendly: 'warm and approachable',
  casual: 'relaxed and conversational',
  enthusiastic: 'excited and energetic',
  grateful: 'thankful and appreciative',
  humorous: 'light-hearted and funny',
};

const LANGUAGES = {
  english: {
    name: 'English',
    native: 'English',
    scriptRule: 'Write in English only.',
  },
  gujarati: {
    name: 'Gujarati',
    native: 'ગુજરાતી',
    scriptRule: 'Write ONLY in Gujarati script (ગુજરાતી લિપિ). Never use English/Latin letters. Use natural spoken Gujarati.',
  },
  hindi: {
    name: 'Hindi',
    native: 'हिन्दी',
    scriptRule: 'Write ONLY in Devanagari script (देवनागरी लिपि). Never use English/Latin letters. Use natural spoken Hindi.',
  },
};

async function getProviders() {
  try {
    const setting = await Setting.findOne({ key: 'aiProviders' });
    if (setting && Array.isArray(setting.value) && setting.value.length) {
      return setting.value
        .filter((p) => p.enabled !== false && p.apiKey && p.apiKey.trim())
        .sort((a, b) => (a.priority || 0) - (b.priority || 0));
    }
  } catch (err) {
    console.error('Failed to read aiProviders setting:', err.message);
  }

  // Backward compatibility: single key
  const legacy = await Setting.findOne({ key: 'openaiApiKey' });
  if (legacy && legacy.value && String(legacy.value).trim() && legacy.value !== 'your_openai_api_key_here') {
    return [{ provider: 'OpenAI', apiKey: legacy.value, model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', priority: 1, enabled: true }];
  }
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey && envKey !== 'your_openai_api_key_here') {
    return [{ provider: 'OpenAI', apiKey: envKey, model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', priority: 1, enabled: true }];
  }
  return [];
}

function makeClient(provider) {
  const options = { apiKey: provider.apiKey };
  if (provider.baseUrl) options.baseURL = provider.baseUrl;
  return new OpenAI(options);
}

async function chatComplete(messages, opts = {}) {
  const { max_tokens = 4000, temperature = 1.2, shopId = null, purpose = 'reviews', reviewsGenerated = 0 } = opts;
  const providers = await getProviders();
  if (!providers.length) {
    console.warn('No AI provider configured - using fallback');
    return null;
  }

  for (const provider of providers) {
    try {
      const openai = makeClient(provider);
      const response = await openai.chat.completions.create({
        model: provider.model || 'gpt-4o-mini',
        messages,
        temperature: temperature,
        max_tokens,
      });

      if (response.usage) {
        TokenUsage.create({
          shop: shopId || null,
          purpose,
          model: response.model || provider.model || 'unknown',
          promptTokens: response.usage.prompt_tokens || 0,
          completionTokens: response.usage.completion_tokens || 0,
          totalTokens: response.usage.total_tokens || 0,
          reviewsGenerated: reviewsGenerated || 0,
          provider: provider.provider || 'unknown',
          success: true,
        }).catch(() => {});
      }
      return response;
    } catch (err) {
      console.warn(`AI provider "${provider.provider || 'unknown'}" failed: ${err.message}`);
      TokenUsage.create({
        shop: shopId || null,
        purpose,
        model: provider.model || 'unknown',
        provider: provider.provider || 'unknown',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        reviewsGenerated: 0,
        success: false,
      }).catch(() => {});
      // try next provider
    }
  }
  return null;
}

function buildReviewPrompt(shopName, businessName, tone, count, language, customPrompt) {
  const toneDesc = REVIEW_TONES[tone] || REVIEW_TONES.friendly;
  const lang = LANGUAGES[language] || LANGUAGES.english;

  const customBlock = customPrompt && customPrompt.trim()
    ? `\nADDITIONAL INSTRUCTIONS:\n${customPrompt.replace(/\[SHOP_NAME\]/g, shopName)}\n`
    : '';

  return `You are a real customer who just visited "${shopName}"${businessName && businessName !== shopName ? ` (${businessName})` : ''}. Write ${count} short Google reviews.

LANGUAGE RULE (MOST IMPORTANT):
- Every review MUST be written in ${lang.name} (${lang.native}).
- ${lang.scriptRule}
${customBlock}
CRITICAL RULES:
- Write like a REAL person - casual, natural, short sentences, small imperfections allowed
- Maximum 3 lines, around 40-50 words each
- MUST naturally mention "${shopName}" in every review
- Tone: ${toneDesc}
- Each review must feel unique and authentic - vary openings, sentence lengths and focus points
- No hashtags, no emojis, no greetings like "Dear", no sign-offs, no star ratings in text

Return ONLY a valid JSON array of strings: ["review1","review2",...]`;
}

async function generateReviews(shopName, businessName, tone, count = 50, language = 'english', shopId = null, customPrompt = '') {
  const response = await chatComplete(
    [{ role: 'user', content: buildReviewPrompt(shopName, businessName, tone, count, language, customPrompt) }],
    { max_tokens: 4000, temperature: 1.2, shopId, purpose: 'reviews', reviewsGenerated: count }
  );

  if (!response) return generateMockReviews(count, language, shopName);

  try {
    const text = (response.choices?.[0]?.message?.content || '').trim();
    const cleaned = text.replace(/```json|```/g, '').trim();
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start === -1 || end === -1 || end <= start) throw new Error('Model did not return a JSON array');

    const reviews = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(reviews)) throw new Error('Invalid response format');

    const unique = [...new Set(reviews.map((r) => String(r).trim()).filter(Boolean))];
    return unique.length > 0 ? unique : generateMockReviews(count, language, shopName);
  } catch (err) {
    console.error('Failed to parse model response, using mock reviews:', err.message);
    return generateMockReviews(count, language, shopName);
  }
}

async function resolveCustomPrompt(shop) {
  if (!shop) return '';
  try {
    const adminSetting = await Setting.findOne({ key: 'defaultPrompt' });
    const adminPrompt = adminSetting?.value?.trim() || '';
    const shopPrompt = (shop.aiPrompt || '').trim();

    if (shop.promptMode === 'merge') {
      if (adminPrompt && shopPrompt) return `${adminPrompt}\n\n${shopPrompt}`;
      return shopPrompt || adminPrompt;
    }
    return shopPrompt || adminPrompt;
  } catch (err) {
    console.error('resolveCustomPrompt failed:', err.message);
    return shop.aiPrompt || '';
  }
}

async function generateReviewsForShop(shop, count) {
  const customPrompt = await resolveCustomPrompt(shop);
  return generateReviews(
    shop.shopName,
    shop.businessName,
    shop.reviewTone,
    count,
    shop.language,
    shop._id,
    customPrompt
  );
}

async function generateAIPrompt({ shopName = '', businessName = '', categoryName = '', description = '', tone = 'friendly', language = 'english' }) {
  const lang = LANGUAGES[language] || LANGUAGES.english;
  const toneDesc = REVIEW_TONES[tone] || REVIEW_TONES.friendly;
  const fallback = buildFallbackPrompt({ shopName, categoryName, toneDesc, lang });

  const providers = await getProviders();
  if (!providers.length) return fallback;

  let lastErr;
  for (const provider of providers) {
    try {
      const openai = makeClient(provider);
      const meta = [
        shopName ? `Shop name: "${shopName}"` : '',
        businessName ? `Registered business name: "${businessName}"` : '',
        categoryName ? `Business category/type: ${categoryName}` : '',
        description ? `About the business: ${description}` : '',
        `Review tone: ${toneDesc}`,
        `Review language: ${lang.name} (${lang.native})`,
      ].filter(Boolean).join('\n');

      const response = await openai.chat.completions.create({
        model: provider.model || 'gpt-4o-mini',
        messages: [{
          role: 'user',
          content: `You write instruction prompts. I need a prompt that will later be given to an AI to generate realistic Google reviews for a business.

${meta}

Write the prompt as 6-10 short instruction lines. Rules for the prompt you write:
- Wherever the shop name should appear in reviews, use the exact placeholder [SHOP_NAME] (never the actual name)
- Must instruct that reviews mention [SHOP_NAME] naturally
- Must instruct that every review is written in ${lang.name} (${lang.native}). ${lang.scriptRule}
- Must mention the tone (${toneDesc})
${categoryName ? `- Should tell the AI to focus on typical aspects for a ${categoryName} business` : ''}

Return ONLY the prompt text itself, no extra explanation.`,
        }],
        temperature: 0.8,
        max_tokens: 600,
      });

      let prompt = (response.choices?.[0]?.message?.content || '').trim().replace(/```/g, '').trim();
      if (!prompt) continue;
      if (!prompt.includes('[SHOP_NAME]')) {
        prompt += '\n- Naturally mention [SHOP_NAME] in every review.';
      }
      TokenUsage.create({
        purpose: 'prompt',
        provider: provider.provider || 'unknown',
        model: response.model || provider.model || 'unknown',
        success: true,
      }).catch(() => {});
      return prompt;
    } catch (err) {
      lastErr = err;
      console.warn(`Prompt-gen provider "${provider.provider || 'unknown'}" failed: ${err.message}`);
    }
  }

  if (lastErr) console.error('All providers failed for prompt generation:', lastErr.message);
  return fallback;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildFallbackPrompt({ shopName, categoryName, toneDesc, lang }) {
  const who = shopName
    ? `[SHOP_NAME]${categoryName ? `, a ${categoryName} business` : ''}`
    : categoryName ? `a ${categoryName} business` : 'the business';

  const openings = [
    `Write short, natural Google reviews for ${who}.`,
    `Create authentic-sounding Google reviews for ${who}.`,
    `Generate genuine customer reviews for ${who}.`,
    `Draft realistic Google reviews as if written by real visitors of ${who}.`,
    `Produce believable, human-written Google reviews for ${who}.`,
    `Write casual, trustworthy Google reviews for ${who}.`,
  ];

  const langRules = [
    `Every review must be written in ${lang.name} (${lang.native}). ${lang.scriptRule}`,
    `All reviews should be in ${lang.name} (${lang.native}) only. ${lang.scriptRule}`,
    `Use ${lang.name} (${lang.native}) for every review. ${lang.scriptRule}`,
    `The language of each review must be ${lang.name} (${lang.native}). ${lang.scriptRule}`,
  ];

  const toneRules = [
    `Tone: ${toneDesc}.`,
    `Keep the tone ${toneDesc}.`,
    `The voice should feel ${toneDesc}.`,
    `Sound ${toneDesc} throughout.`,
  ];

  const lengthRules = [
    `Each review must sound like a real customer wrote it - maximum 40-50 words.`,
    `Keep every review under 50 words, like a genuine customer.`,
    `Reviews should be brief (around 40-50 words) and believable.`,
    `Write concise reviews, roughly 40-50 words, as a real person would.`,
  ];

  const mentionRules = [
    `Naturally mention [SHOP_NAME] in every review.`,
    `Work [SHOP_NAME] into each review naturally.`,
    `Each review should reference [SHOP_NAME] in a natural way.`,
    `Include [SHOP_NAME] organically in all reviews.`,
  ];

  const focusPool = [
    `service quality and how staff treated you`,
    `the overall experience of the visit`,
    `pricing and value for money`,
    `how friendly and helpful the staff were`,
    `the cleanliness and atmosphere of the place`,
    `how quick and smooth the service was`,
    `product/goods quality and variety`,
    `whether you'd recommend it to others`,
  ];
  const focusRules = [
    `Focus on real experience: ${shuffle(focusPool).slice(0, 3).join(', ')}.`,
    `Highlight genuine details like ${shuffle(focusPool).slice(0, 3).join(', ')}.`,
    `Touch on aspects such as ${shuffle(focusPool).slice(0, 3).join(', ')}.`,
  ];

  const styleRules = [
    `Vary openings and sentence style; no emojis, no hashtags, no greetings, no sign-offs.`,
    `Make each review distinct in style; avoid emojis, hashtags, greetings and sign-offs.`,
    `Mix up how each review starts and reads; skip emojis, hashtags and formal greetings.`,
    `Keep reviews unique in phrasing; no emojis, hashtags, greetings or closing lines.`,
  ];

  const lines = [
    pick(openings),
    `- ${pick(langRules)}`,
    `- ${pick(toneRules)}`,
    `- ${pick(lengthRules)}`,
    `- ${pick(mentionRules)}`,
    `- ${pick(focusRules)}`,
    `- ${pick(styleRules)}`,
  ];

  return lines.join('\n');
}

const REVIEW_PARTS = {
  english: {
    openers: [
      'honestly,', 'not gonna lie,', 'tbh,', 'gotta say,', 'real talk,', 'ok so',
      'look,', 'man,', 'seriously,', 'i have to say,', 'wow,', 'so',
    ],
    aspects: [
      'the staff was super friendly and helpful',
      'service was quick and smooth',
      'the quality is top notch',
      'prices are very reasonable',
      'the place is clean and well organized',
      'they really know their stuff',
      'got exactly what i needed',
      'never had a bad experience here',
      'they treat you like a regular',
      'everything was fresh and well stocked',
      'checkout was fast with no long waits',
      'the owner is genuinely nice',
      'they go the extra mile for customers',
      'great value for money',
      'always consistent quality every visit',
      'they helped me find exactly what i wanted',
      'the attention to detail is impressive',
      'no pushy sales, just honest help',
      'the whole experience felt effortless',
      'they sorted me out without any fuss',
    ],
    closers: [
      'definitely coming back.', 'highly recommend.', 'will visit again for sure.',
      'totally worth it.', 'five stars from me.', "i'll be a regular now.",
      "can't complain at all.", 'this is my go-to spot now.',
      "really happy i found this place.", "would tell my friends about it.",
      'earned a loyal customer.', 'nothing to fault here.',
    ],
    shopLines: [
      '{shop} never disappoints.', 'this is why i keep coming to {shop}.',
      '{shop} has earned a loyal customer.', 'glad {shop} is nearby.',
    ],
    joiner: ' ',
  },
  gujarati: {
    openers: ['ખરેખર,', 'સાચે જ,', 'માનવું પડશે કે', 'એકદમ', 'સીધી વાત છે કે', 'અચાનક જ'],
    aspects: [
      'સ્ટાફ ખૂબ જ વિનમ્ર અને મદદરૂપ છે',
      'સેવા એકદમ ઝડપી અને સરળ છે',
      'ક્વોલિટી ઉત્તમ છે',
      'ભાવ એકદમ વાજબી છે',
      'દુકાન સાફ-સુથરી અને વ્યવસ્થિત છે',
      'માલિક ખૂબ જ સારી રીતે માર્ગદર્શન આપે છે',
      'જે જોઈએ એ બધું જ મળી જાય છે',
      'અત્યાર સુધી કોઈ ફરિયાદ નથી',
      'ગ્રાહક સાથે ખૂબ જ સારો વ્યવહાર કરે છે',
      'બધું જ તાજું અને સારી રીતે ગોઠવેલું છે',
      'કોઈ ઉતાવળ વગર ધીરજથી સેવા આપે છે',
      'પૈસાની સાચી કિંમત મળે છે',
      'દર વખતે સરસ અનુભવ થાય છે',
      'સામાનની વિવિધતા ખૂબ સારી છે',
    ],
    closers: [
      'ફરીથી ચોક્કસ આવીશ.', 'ખૂબ જ ભલામણ કરું છું.', 'હવે અહીં જ આવીશ.',
      'ખરેખર ગમ્યું.', 'પાંચ સ્ટાર આપીશ.', 'બિલકુલ વિશ્વાસપાત્ર જગ્યા છે.',
      'કોઈ ફરિયાદ નથી.', 'મન ગયું અહીં.',
    ],
    shopLines: [
      '{shop} ક્યારેય નિરાશ નથી કરતું.', 'એટલે જ હું {shop} પર આવતો રહું છું.',
      '{shop} એ વિશ્વાસ જીતી લીધો છે.',
    ],
    joiner: '. ',
  },
  hindi: {
    openers: ['सच में,', 'वाकई,', 'मानना पड़ेगा कि', 'एकदम', 'सीधी बात है कि', 'अचानक ही'],
    aspects: [
      'स्टाफ बहुत विनम्र और मददगार है',
      'सर्विस एकदम तेज और आसान है',
      'क्वालिटी शानदार है',
      'दाम एकदम वाजिब हैं',
      'दुकान साफ-सुथरी और व्यवस्थित है',
      'मालिक बहुत अच्छी तरह गाइड करते हैं',
      'जो चाहिए वो सब मिल जाता है',
      'अब तक कोई शिकायत नहीं हुई',
      'ग्राहक के साथ बहुत अच्छा व्यवहार करते हैं',
      'सब कुछ ताजा और अच्छी तरह सजा है',
      'बिना जल्दबाजी धैर्य से सर्विस देते हैं',
      'पैसों की सही कीमत मिलती है',
      'हर बार बढ़िया अनुभव होता है',
      'सामान की वैराइटी बहुत अच्छी है',
    ],
    closers: [
      'फिर से जरूर आऊंगा।', 'खूब सलाह दूंगा।', 'अब यहां ही आऊंगा।',
      'सच में पसंद आया।', 'पांच स्टार दूंगा।', 'पूरी तरह भरोसेमंद जगह है।',
      'कोई शिकायत नहीं।', 'मन खुश हो गया।',
    ],
    shopLines: [
      '{shop} कभी निराश नहीं करता।', 'इसीलिए मैं {shop} पर आता रहता हूं।',
      '{shop} ने भरोसा जीत लिया है।',
    ],
    joiner: '. ',
  },
};

function buildComboReview(language, shopName) {
  const parts = REVIEW_PARTS[language] || REVIEW_PARTS.english;
  const bits = [];
  if (Math.random() < 0.5) bits.push(pick(parts.openers));
  const chosen = shuffle(parts.aspects).slice(0, 2 + Math.floor(Math.random() * 2));
  bits.push(...chosen);
  if (shopName && Math.random() < 0.55) bits.push(pick(parts.shopLines).replace('{shop}', shopName));
  else if (Math.random() < 0.85) bits.push(pick(parts.closers));
  let text = bits.join(parts.joiner).replace(/\s+/g, ' ').trim();
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return text;
}

function generateMockReviews(count, language = 'english', shopName = '') {
  const pools = {
    english: [
      'honestly this shop is a lifesaver. staff is super chill and they actually know what they\'re doing. prices won\'t break your bank either',
      'been going here for a while now and still haven\'t found a reason to complain. everything\'s just right every single time',
      'ok so i was a bit skeptical at first but man was i wrong. the quality is legit. you can tell they care about what they do',
      'not gonna lie this place surprised me. quick service, clean place, and they didn\'t try to upsell me random stuff. respect',
      'finally a place that gets it. no drama, no nonsense, just good honest work. the kind of shop you tell your friends about',
      'bro this spot is actually fire. walked in not knowing what to expect and left with a smile. definitely coming back',
      'tbh i don\'t usually write reviews but these folks earned it. everything was smooth and they treated me like a regular',
      'went there on a friend\'s recommendation and now i get why. proper quality and the vibes are just right. solid experience',
      'look i\'ve tried a bunch of places around here and this one just hits different. consistent quality, fair pricing. can\'t ask for more',
      'you know that feeling when you find a place that just works? yeah that\'s this shop. no fuss, no stress, just good service',
      'honestly don\'t understand how they keep it this good every time. maybe they just genuinely enjoy what they do. shows in the work',
      'came in with a problem, left with a solution. that\'s the kind of service that keeps people coming back. simple as that',
      'straight up one of the better experiences i\'ve had in a minute. no complaints whatsoever. keep doing your thing guys',
      'if you\'re reading this just go already. been putting it off myself and now i\'m kicking myself for not coming sooner',
      'real talk - it\'s hard to find good service these days but this place delivers. no cap, no gimmicks, just quality',
      'first time customer and they made it feel like i\'ve been coming for years. that\'s rare. definitely earned a loyal customer',
      'not much to say except they got it right. everything from how they greet you to how they handle your request. top class',
      'would give 6 stars if i could. the little things matter and these guys pay attention to all of them. impressed',
      'heard about this place through word of mouth and the hype is real. walked in curious, walked out as a fan. simple as that',
      'sometimes you just need a place that doesn\'t mess around and gets the job done right. this is that place. period',
    ],
    gujarati: [
      'ખૂબ જ સરસ દુકાન છે. સ્ટાફનો વ્યવહાર એકદમ સરસ અને કામ પણ સમય પર થાય છે.',
      'ઘણા સમયથી અહીં આવું છું, આજ સુધી કોઈ ફરિયાદ નથી. બધું જ વ્યવસ્થિત મળે છે.',
      'પહેલા થોડો ડાઉટ હતો, પણ હવે ખબર પડી કે આ લોકો સાચું કામ કરે છે. ક્વોલિટીમાં કોઈ સમાધાન નહીં.',
      'સારો અનુભવ રહ્યો. સ્ટાફ વિનમ્ર છે અને ભાવ પણ વાજબી છે. ફરીથી આવીશ.',
      'મિત્રે કહ્યું હતું એટલે આવ્યો, અને ખરેખર સારું નીકળ્યું. સેવા એકદમ ઝડપી છે.',
      'દુકાન સાફ-સુથરી છે અને માણસો પણ ખૂબ સહકાર આપે છે. નિશ્ચિંત થઈને આવો.',
      'કામની ગુણવત્તા ઉત્તમ છે. સમય પર ડિલિવરી અને યોગ્ય માર્ગદર્શન પણ મળે છે.',
      'આસપાસની બીજી દુકાનો કરતાં અહીં સેવા અને ભાવ બંને સારા છે.',
      'પહેલી વાર આવ્યો છું, પણ હવે રેગ્યુલર થઈ જઈશ. વ્યવહાર ખૂબ જ સારો છે.',
      'જે જોઈએ એ બધું જ અહીં મળી જાય છે. માલિક ખૂબ જ સારી રીતે માર્ગદર્શન આપે છે.',
      'ગુણવત્તા અને સેવા બંનેમાં ઉત્તમ. પરિવાર સાથે આવવા જેવી જગ્યા છે.',
      'નાની દુકાન છે પણ સામાન અને સેવા મોટા સ્ટોર જેવી છે. ખૂબ ગમ્યું.',
      'વર્ષોથી અહીંનો ઉપયોગ કરું છું. વિશ્વાસ રાખી શકાય એવી દુકાન છે.',
      'સ્ટાફ ખૂબ જ ધીરજથી બધું સમજાવે છે. ઉતાવળમાં પણ કામ પૂરું કરી આપે છે.',
      'ભાવ એકદમ વાજબી અને ક્વોલિટી સાચી. બિલકુલ વિશ્વાસપાત્ર દુકાન.',
      'ફોન પર પણ ઝડપથી રિસ્પોન્સ મળે છે અને કામ પણ એટલું જ સરસ.',
      'સમયસર કામ પૂરું કરી આપ્યું, એ જ સૌથી મોટી વાત છે. આભાર!',
      'અહીંનો અનુભવ ખૂબ સારો રહ્યો. દરેકને અહીં આવવાની સલાહ આપીશ.',
      'સારો સામાન, સારો વ્યવહાર અને યોગ્ય માર્ગદર્શન — બધું જ મળે છે.',
      'દુકાનનું કામ એકદમ પ્રોફેશનલ છે. કોઈ પણ શંકા વિના આવી શકો છો.',
    ],
    hindi: [
      'बहुत ही बढ़िया दुकान है। स्टाफ का व्यवहार बहुत अच्छा और काम भी समय पर होता है।',
      'काफी समय से यहाँ आ रहा हूं, आज तक कोई शिकायत नहीं हुई। सब कुछ व्यवस्थित मिलता है।',
      'पहले थोड़ा शक था, लेकिन अब पता चला कि ये लोग सच में अच्छा काम करते हैं। क्वालिटी में कोई समझौता नहीं।',
      'अच्छा अनुभव रहा। स्टाफ विनम्र है और दाम भी वाजिब हैं। फिर से आऊंगा।',
      'दोस्त ने कहा था इसलिए आया, और सच में अच्छा निकला। सर्विस एकदम तेज है।',
      'दुकान साफ-सुथरी है और लोग भी बहुत सहयोग करते हैं। बेफिक्र होकर आइए।',
      'काम की क्वालिटी शानदार है। समय पर डिलीवरी और सही सलाह भी मिलती है।',
      'आसपास की दूसरी दुकानों के मुकाबले यहां सर्विस और दाम दोनों बेहतर हैं।',
      'पहली बार आया हूं, लेकिन अब रेगुलर हो जाऊंगा। व्यवहार बहुत ही अच्छा है।',
      'जो चाहिए वो सब यहां मिल जाता है। मालिक बहुत अच्छी तरह गाइड करते हैं।',
      'क्वालिटी और सर्विस दोनों में बढ़िया। परिवार के साथ आने लायक जगह है।',
      'छोटी दुकान है लेकिन सामान और सर्विस बड़े स्टोर जैसी है। बहुत पसंद आई।',
      'सालों से यहां से ही खरीदारी करता हूं। भरोसेमंद दुकान है।',
      'स्टाफ बहुत धैर्य से सब समझाता है। जल्दी में भी काम पूरा कर देते हैं।',
      'दाम एकदम वाजिब और क्वालिटी असली। पूरी तरह भरोसेमंद दुकान है।',
      'फोन पर भी तुरंत रिस्पॉन्स मिलता है और काम भी उतना ही अच्छा।',
      'समय पर काम पूरा कर दिया, यही सबसे बड़ी बात है। धन्यवाद!',
      'यहां का अनुभव बहुत अच्छा रहा। सबको यहां आने की सलाह दूंगा।',
      'अच्छा सामान, अच्छा व्यवहार और सही गाइडेंस — सब कुछ मिलता है।',
      'दुकान का काम एकदम प्रोफेशनल है। बिना किसी शक के आ सकते हैं।',
    ],
  };

  const basePool = pools[language] || pools.english;
  const unique = new Set();

  for (const text of basePool) {
    let t = text;
    if (shopName && !t.includes(shopName) && Math.random() > 0.5) {
      if (language === 'gujarati') t = `${t} ${shopName} ની સેવા ખરેખર સારી છે.`;
      else if (language === 'hindi') t = `${t} ${shopName} की सर्विस सच में अच्छी है।`;
      else t = `${t} (${shopName})`;
    }
    unique.add(t);
  }

  let guard = 0;
  while (unique.size < count && guard < count * 40) {
    unique.add(buildComboReview(language, shopName));
    guard++;
  }

  const all = shuffle([...unique]);
  return all.slice(0, count);
}

module.exports = { generateReviews, generateReviewsForShop, generateAIPrompt };
