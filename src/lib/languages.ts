export interface SupportedLanguage {
  code: string; // BCP-47 speech code e.g. hi-IN, en-US
  name: string; // English name for LLM prompt
  nativeLabel: string; // Display name
  voiceKeywords: string[]; // Spoken phrases to switch to this language
  jarvisGreeting: string;
}

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  {
    code: 'en-US',
    name: 'English',
    nativeLabel: 'English',
    voiceKeywords: ['english', 'angrezi', 'अंग्रेजी', 'इंग्लिश'],
    jarvisGreeting: 'ClearWay Jarvis guidance ready in English. I will watch your path and guide every step.',
  },
  {
    code: 'hi-IN',
    name: 'Hindi',
    nativeLabel: 'हिन्दी (Hindi)',
    voiceKeywords: ['hindi', 'हिंदी', 'हिन्दी', 'hindustani'],
    jarvisGreeting: 'क्लियरवे जार्विस गाइड हिंदी में तैयार है। मैं आपके सामने की हर चीज़ देखकर आपको सही रास्ता बताऊँगा।',
  },
  {
    code: 'hi-Latn',
    name: 'Hinglish (Hindi in simple conversational style)',
    nativeLabel: 'Hinglish (Mix)',
    voiceKeywords: ['hinglish', 'हिंग्लिश'],
    jarvisGreeting: 'ClearWay Jarvis Hinglish mode mein ready hai. Main camera se dekh kar aapko har step clear bataunga.',
  },
  {
    code: 'bn-IN',
    name: 'Bengali',
    nativeLabel: 'বাংলা (Bengali)',
    voiceKeywords: ['bengali', 'bangla', 'বাংলা'],
    jarvisGreeting: 'ClearWay গাইড বাংলায় প্রস্তুত। আমি আপনার সামনের পথ ও প্রতিটি বস্তু জানিয়ে দেব।',
  },
  {
    code: 'ta-IN',
    name: 'Tamil',
    nativeLabel: 'தமிழ் (Tamil)',
    voiceKeywords: ['tamil', 'தமிழ்'],
    jarvisGreeting: 'ClearWay வழிகாட்டி தமிழில் தயாராக உள்ளது. உங்கள் பாதையை பாதுகாப்பாக வழிநடத்துவேன்.',
  },
  {
    code: 'te-IN',
    name: 'Telugu',
    nativeLabel: 'తెలుగు (Telugu)',
    voiceKeywords: ['telugu', 'తెలుగు'],
    jarvisGreeting: 'ClearWay గైడ్ తెలుగులో సిద్ధంగా ఉంది. మీ ముందున్న మార్గాన్ని స్పష్టంగా తెలియజేస్తాను.',
  },
  {
    code: 'mr-IN',
    name: 'Marathi',
    nativeLabel: 'मराठी (Marathi)',
    voiceKeywords: ['marathi', 'मराठी'],
    jarvisGreeting: 'ClearWay मार्गदर्शक मराठीत तयार आहे. मी तुमच्या समोरील प्रत्येक वस्तू आणि रस्ता स्पष्ट सांगेन.',
  },
  {
    code: 'gu-IN',
    name: 'Gujarati',
    nativeLabel: 'ગુજરાતી (Gujarati)',
    voiceKeywords: ['gujarati', 'ગુજરાતી'],
    jarvisGreeting: 'ClearWay માર્ગદર્શક ગુજરાતીમાં તૈયાર છે. હું તમને સુરક્ષિત રસ્તો બતાવીશ.',
  },
  {
    code: 'kn-IN',
    name: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ (Kannada)',
    voiceKeywords: ['kannada', 'ಕನ್ನಡ'],
    jarvisGreeting: 'ClearWay ಮಾರ್ಗದರ್ಶಿ ಕನ್ನಡದಲ್ಲಿ ಸಿದ್ಧವಾಗಿದೆ. ನಿಮ್ಮ ಮುಂದಿರುವ ದಾರಿಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ತಿಳಿಸುತ್ತೇನೆ.',
  },
  {
    code: 'ml-IN',
    name: 'Malayalam',
    nativeLabel: 'മലയാളം (Malayalam)',
    voiceKeywords: ['malayalam', 'മലയാളം'],
    jarvisGreeting: 'ClearWay സഹായി മലയാളത്തിൽ തയ്യാറാണ്. സുരക്ഷിതമായ വഴി ഞാൻ പറഞ്ഞുതരാം.',
  },
  {
    code: 'pa-IN',
    name: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ (Punjabi)',
    voiceKeywords: ['punjabi', 'ਪੰਜਾਬੀ'],
    jarvisGreeting: 'ClearWay ਗਾਈਡ ਪੰਜਾਬੀ ਵਿੱਚ ਤਿਆਰ ਹੈ। ਮੈਂ ਤੁਹਾਨੂੰ ਹਰ ਕਦਮ ਸੁਰੱਖਿਅਤ ਦੱਸਾਂਗਾ।',
  },
  {
    code: 'ur-PK',
    name: 'Urdu',
    nativeLabel: 'اردو (Urdu)',
    voiceKeywords: ['urdu', 'اردو'],
    jarvisGreeting: 'کلیئر وے گائیڈ اردو میں تیار ہے۔ میں آپ کو ہر قدم واضح رہنمائی دوں گا۔',
  },
  {
    code: 'es-ES',
    name: 'Spanish',
    nativeLabel: 'Español (Spanish)',
    voiceKeywords: ['spanish', 'español', 'espanol'],
    jarvisGreeting: 'Guía ClearWay lista en español. Te indicaré cada objeto y el camino más seguro.',
  },
  {
    code: 'fr-FR',
    name: 'French',
    nativeLabel: 'Français (French)',
    voiceKeywords: ['french', 'français', 'francais'],
    jarvisGreeting: 'Guide ClearWay prêt en français. Je vais vous guider pas à pas en toute sécurité.',
  },
  {
    code: 'ar-SA',
    name: 'Arabic',
    nativeLabel: 'العربية (Arabic)',
    voiceKeywords: ['arabic', 'عربي', 'العربية'],
    jarvisGreeting: 'مرشد كلير واي جاهز باللغة العربية. سأصف لك كل ما أمامك وأرشدك للطريق الآمن.',
  },
  {
    code: 'de-DE',
    name: 'German',
    nativeLabel: 'Deutsch (German)',
    voiceKeywords: ['german', 'deutsch'],
    jarvisGreeting: 'ClearWay-Navigation auf Deutsch bereit. Ich führe Sie sicher um jedes Hindernis.',
  },
  {
    code: 'pt-BR',
    name: 'Portuguese',
    nativeLabel: 'Português (Portuguese)',
    voiceKeywords: ['portuguese', 'português', 'portugues'],
    jarvisGreeting: 'Guia ClearWay pronto em português. Vou descrever tudo à frente e guiar seu caminho.',
  },
  {
    code: 'ja-JP',
    name: 'Japanese',
    nativeLabel: '日本語 (Japanese)',
    voiceKeywords: ['japanese', '日本語'],
    jarvisGreeting: 'ClearWayガイドは日本語で準備完了です。前方の物体と安全な道をご案内します。',
  },
  {
    code: 'zh-CN',
    name: 'Chinese (Mandarin)',
    nativeLabel: '中文 (Chinese)',
    voiceKeywords: ['chinese', 'mandarin', '中文'],
    jarvisGreeting: 'ClearWay 语音导航已切换为中文。我会实时识别前方物体并为您指引安全路线。',
  },
];

export function findLanguageByCode(code: string): SupportedLanguage {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}

export function detectSpokenLanguageSwitch(transcript: string): SupportedLanguage | null {
  const lower = transcript.toLowerCase();
  const hasSwitchIntent =
    lower.includes('speak') ||
    lower.includes('language') ||
    lower.includes('bolo') ||
    lower.includes('बोलो') ||
    lower.includes('भाषा') ||
    lower.includes('switch to') ||
    lower.includes('talk in') ||
    lower.includes('mein baat') ||
    lower.includes('में बोलो');

  if (!hasSwitchIntent) return null;

  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang.voiceKeywords.some((kw) => lower.includes(kw))) {
      return lang;
    }
  }
  return null;
}

export function getSpeechRecognitionLang(code: string): string {
  if (code === 'hi-Latn') return 'hi-IN';
  return code;
}
