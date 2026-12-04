export interface SupportedLanguage {
  code: string; // BCP-47 speech code e.g. hi-IN, en-US
  name: string; // English name for LLM & Jarvis voice prompt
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
    code: 'or-IN',
    name: 'Odia',
    nativeLabel: 'ଓଡ଼ିଆ (Odia)',
    voiceKeywords: ['odia', 'oriya', 'ଓଡ଼ିଆ'],
    jarvisGreeting: 'ClearWay ଗାଇଡ୍ ଓଡ଼ିଆରେ ପ୍ରସ୍ତୁତ ଅଛି। ମୁଁ ଆପଣଙ୍କ ସାମନା ପଥ ଓ ସୁରକ୍ଷିତ ରାସ୍ତା ଜଣାଇବି।',
  },
  {
    code: 'as-IN',
    name: 'Assamese',
    nativeLabel: 'অসমীয়া (Assamese)',
    voiceKeywords: ['assamese', 'axomiya', 'অসমীয়া'],
    jarvisGreeting: 'ClearWay গাইড অসমীয়াত সাজু আছে। মই আপোনাৰ সন্মুখৰ পথ আৰু বস্তু স্পষ্টকৈ জনাম।',
  },
  {
    code: 'ur-PK',
    name: 'Urdu',
    nativeLabel: 'اردو (Urdu)',
    voiceKeywords: ['urdu', 'اردو'],
    jarvisGreeting: 'کلیئر وے گائیڈ اردو میں تیار ہے۔ میں آپ کو ہر قدم واضح رہنمائی دوں گا۔',
  },
  {
    code: 'ne-NP',
    name: 'Nepali',
    nativeLabel: 'नेपाली (Nepali)',
    voiceKeywords: ['nepali', 'नेपाली'],
    jarvisGreeting: 'ClearWay गाइड नेपालीमा तयार छ। म तपाईंको अगाडिको बाटो र वस्तुहरू स्पष्ट बताउनेछु।',
  },
  {
    code: 'si-LK',
    name: 'Sinhala',
    nativeLabel: 'සිංහල (Sinhala)',
    voiceKeywords: ['sinhala', 'සිංහල'],
    jarvisGreeting: 'ClearWay මාර්ගෝපදේශකය සිංහලෙන් සූදානම්. මම ඔබේ ඉදිරි මාර්ගය පැහැදිලිව කියන්නම්.',
  },
  {
    code: 'bho-IN',
    name: 'Bhojpuri',
    nativeLabel: 'भोजपुरी (Bhojpuri)',
    voiceKeywords: ['bhojpuri', 'भोजपुरी'],
    jarvisGreeting: 'ClearWay गाइड भोजपुरी में तैयार बा। हम राउर आगे के रास्ता आ हर चीज साफ बताइब।',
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
    code: 'it-IT',
    name: 'Italian',
    nativeLabel: 'Italiano (Italian)',
    voiceKeywords: ['italian', 'italiano'],
    jarvisGreeting: 'Guida ClearWay pronta in italiano. Ti descriverò ogni ostacolo e il percorso sicuro.',
  },
  {
    code: 'ru-RU',
    name: 'Russian',
    nativeLabel: 'Русский (Russian)',
    voiceKeywords: ['russian', 'русский'],
    jarvisGreeting: 'Навигатор ClearWay готов на русском языке. Я подскажу все препятствия и безопасный путь.',
  },
  {
    code: 'zh-CN',
    name: 'Chinese (Mandarin)',
    nativeLabel: '中文 简体 (Chinese Mandarin)',
    voiceKeywords: ['chinese', 'mandarin', '中文', '普通话'],
    jarvisGreeting: 'ClearWay 语音导航已切换为中文。我会实时识别前方物体并为您指引安全路线。',
  },
  {
    code: 'zh-HK',
    name: 'Chinese (Cantonese)',
    nativeLabel: '粵語 (Cantonese)',
    voiceKeywords: ['cantonese', '粵語', '广东话'],
    jarvisGreeting: 'ClearWay 廣東話導航已經準備好。我會即時幫你睇路同講前方障礙物。',
  },
  {
    code: 'ja-JP',
    name: 'Japanese',
    nativeLabel: '日本語 (Japanese)',
    voiceKeywords: ['japanese', '日本語'],
    jarvisGreeting: 'ClearWayガイドは日本語で準備完了です。前方の物体と安全な道をご案内します。',
  },
  {
    code: 'ko-KR',
    name: 'Korean',
    nativeLabel: '한국어 (Korean)',
    voiceKeywords: ['korean', '한국어'],
    jarvisGreeting: 'ClearWay 안내가 한국어로 준비되었습니다. 앞의 물체와 안전한 길을 바로 알려드릴게요.',
  },
  {
    code: 'tr-TR',
    name: 'Turkish',
    nativeLabel: 'Türkçe (Turkish)',
    voiceKeywords: ['turkish', 'türkçe', 'turkce'],
    jarvisGreeting: 'ClearWay rehberi Türkçe olarak hazır. Önünüzdeki nesneleri ve en güvenli yolu hemen bildireceğim.',
  },
  {
    code: 'id-ID',
    name: 'Indonesian',
    nativeLabel: 'Bahasa Indonesia (Indonesian)',
    voiceKeywords: ['indonesian', 'bahasa indonesia', 'indonesia'],
    jarvisGreeting: 'Panduan ClearWay siap dalam bahasa Indonesia. Saya akan memandu langkah dan jalur aman Anda.',
  },
  {
    code: 'ms-MY',
    name: 'Malay',
    nativeLabel: 'Bahasa Melayu (Malay)',
    voiceKeywords: ['malay', 'melayu', 'bahasa melayu'],
    jarvisGreeting: 'Panduan ClearWay sedia dalam Bahasa Melayu. Saya akan tunjukkan laluan selamat untuk anda.',
  },
  {
    code: 'vi-VN',
    name: 'Vietnamese',
    nativeLabel: 'Tiếng Việt (Vietnamese)',
    voiceKeywords: ['vietnamese', 'tiếng việt', 'tieng viet'],
    jarvisGreeting: 'Hướng dẫn ClearWay đã sẵn sàng bằng tiếng Việt. Tôi sẽ báo vật cản và lối đi an toàn cho bạn.',
  },
  {
    code: 'th-TH',
    name: 'Thai',
    nativeLabel: 'ไทย (Thai)',
    voiceKeywords: ['thai', 'ไทย'],
    jarvisGreeting: 'ระบบนำทาง ClearWay พร้อมใช้งานภาษาไทยแล้ว ฉันจะบอกสิ่งกีดขวางและเส้นทางที่ปลอดภัยให้คุณทันที',
  },
  {
    code: 'fil-PH',
    name: 'Filipino (Tagalog)',
    nativeLabel: 'Filipino / Tagalog',
    voiceKeywords: ['filipino', 'tagalog'],
    jarvisGreeting: 'Handa na ang ClearWay sa Filipino. Sasabihin ko ang mga bagay sa harap at ang pinakaligtas na daan.',
  },
  {
    code: 'my-MM',
    name: 'Burmese',
    nativeLabel: 'မြန်မာ (Burmese)',
    voiceKeywords: ['burmese', 'myanmar', 'မြန်မာ'],
    jarvisGreeting: 'ClearWay လမ်းညွှန်ကို မြန်မာဘာသာဖြင့် အသင့်ဖြစ်ပါပြီ။ ရှေ့ရှိအရာများနှင့် လုံခြုံသောလမ်းကို ပြောပြပေးပါမည်။',
  },
  {
    code: 'km-KH',
    name: 'Khmer',
    nativeLabel: 'ខ្មែរ (Khmer)',
    voiceKeywords: ['khmer', 'cambodian', 'ខ្មែរ'],
    jarvisGreeting: 'ClearWay ត្រៀមរួចរាល់ជាភាសាខ្មែរ។ ខ្ញុំនឹងប្រាប់អ្នកអំពីវត្ថុខាងមុខ និងផ្លូវដែលមានសុវត្ថិភាព។',
  },
  {
    code: 'fa-IR',
    name: 'Persian (Farsi)',
    nativeLabel: 'فارسی (Persian)',
    voiceKeywords: ['persian', 'farsi', 'فارسی'],
    jarvisGreeting: 'راهنمای ClearWay به زبان فارسی آماده است. موانع پیش رو و مسیر امن را فوری به شما می‌گویم.',
  },
  {
    code: 'he-IL',
    name: 'Hebrew',
    nativeLabel: 'עברית (Hebrew)',
    voiceKeywords: ['hebrew', 'עברית'],
    jarvisGreeting: 'מדריך ClearWay מוכן בעברית. אזהה מכשולים ואנחה אותך במסלול הבטוח ביותר.',
  },
  {
    code: 'nl-NL',
    name: 'Dutch',
    nativeLabel: 'Nederlands (Dutch)',
    voiceKeywords: ['dutch', 'nederlands'],
    jarvisGreeting: 'ClearWay staat klaar in het Nederlands. Ik geef obstakels en de veiligste route direct door.',
  },
  {
    code: 'pl-PL',
    name: 'Polish',
    nativeLabel: 'Polski (Polish)',
    voiceKeywords: ['polish', 'polski'],
    jarvisGreeting: 'Przewodnik ClearWay jest gotowy po polsku. Na bieżąco wskażę przeszkody i bezpieczną trasę.',
  },
  {
    code: 'uk-UA',
    name: 'Ukrainian',
    nativeLabel: 'Українська (Ukrainian)',
    voiceKeywords: ['ukrainian', 'українська'],
    jarvisGreeting: 'Навігатор ClearWay готовий українською. Я одразу підкажу перешкоди та безпечний шлях.',
  },
  {
    code: 'sv-SE',
    name: 'Swedish',
    nativeLabel: 'Svenska (Swedish)',
    voiceKeywords: ['swedish', 'svenska'],
    jarvisGreeting: 'ClearWay är redo på svenska. Jag guidar dig förbi hinder längs den säkraste vägen.',
  },
  {
    code: 'nb-NO',
    name: 'Norwegian',
    nativeLabel: 'Norsk (Norwegian)',
    voiceKeywords: ['norwegian', 'norsk'],
    jarvisGreeting: 'ClearWay er klar på norsk. Jeg varsler hindringer og viser deg den tryggeste veien.',
  },
  {
    code: 'da-DK',
    name: 'Danish',
    nativeLabel: 'Dansk (Danish)',
    voiceKeywords: ['danish', 'dansk'],
    jarvisGreeting: 'ClearWay er klar på dansk. Jeg fortæller straks om forhindringer og den sikreste vej.',
  },
  {
    code: 'fi-FI',
    name: 'Finnish',
    nativeLabel: 'Suomi (Finnish)',
    voiceKeywords: ['finnish', 'suomi'],
    jarvisGreeting: 'ClearWay on valmis suomeksi. Kerron heti esteistä ja turvallisimmasta reitistä.',
  },
  {
    code: 'el-GR',
    name: 'Greek',
    nativeLabel: 'Ελληνικά (Greek)',
    voiceKeywords: ['greek', 'ελληνικά'],
    jarvisGreeting: 'Ο οδηγός ClearWay είναι έτοιμος στα ελληνικά. Θα σας ενημερώνω άμεσα για εμπόδια και ασφαλή πορεία.',
  },
  {
    code: 'cs-CZ',
    name: 'Czech',
    nativeLabel: 'Čeština (Czech)',
    voiceKeywords: ['czech', 'čeština', 'cestina'],
    jarvisGreeting: 'Průvodce ClearWay je připraven v češtině. Okamžitě nahlásím překážky a bezpečnou cestu.',
  },
  {
    code: 'hu-HU',
    name: 'Hungarian',
    nativeLabel: 'Magyar (Hungarian)',
    voiceKeywords: ['hungarian', 'magyar'],
    jarvisGreeting: 'A ClearWay magyar nyelven készen áll. Azonnal jelzem az akadályokat és a biztonságos utat.',
  },
  {
    code: 'ro-RO',
    name: 'Romanian',
    nativeLabel: 'Română (Romanian)',
    voiceKeywords: ['romanian', 'română', 'romana'],
    jarvisGreeting: 'Ghidul ClearWay este gata în limba română. Îți voi indica imediat obstacolele și drumul sigur.',
  },
  {
    code: 'bg-BG',
    name: 'Bulgarian',
    nativeLabel: 'Български (Bulgarian)',
    voiceKeywords: ['bulgarian', 'български'],
    jarvisGreeting: 'ClearWay е готов на български. Веднага ще ви насочвам около препятствията по безопасния път.',
  },
  {
    code: 'hr-HR',
    name: 'Croatian',
    nativeLabel: 'Hrvatski (Croatian)',
    voiceKeywords: ['croatian', 'hrvatski'],
    jarvisGreeting: 'ClearWay vodič je spreman na hrvatskom. Odmah javljam prepreke i najsigurniji put.',
  },
  {
    code: 'sr-RS',
    name: 'Serbian',
    nativeLabel: 'Српски (Serbian)',
    voiceKeywords: ['serbian', 'srpski', 'српски'],
    jarvisGreeting: 'ClearWay водич је спреман на српском. Одмах ћу пријавити препреке и безбедан пут.',
  },
  {
    code: 'sk-SK',
    name: 'Slovak',
    nativeLabel: 'Slovenčina (Slovak)',
    voiceKeywords: ['slovak', 'slovenčina', 'slovencina'],
    jarvisGreeting: 'Sprievodca ClearWay je pripravený v slovenčine. Ihneď oznámim prekážky a bezpečnú trasu.',
  },
  {
    code: 'ca-ES',
    name: 'Catalan',
    nativeLabel: 'Català (Catalan)',
    voiceKeywords: ['catalan', 'català', 'catala'],
    jarvisGreeting: 'La guia ClearWay està a punt en català. T’indicaré els obstacles i el camí més segur.',
  },
  {
    code: 'sw-KE',
    name: 'Swahili',
    nativeLabel: 'Kiswahili (Swahili)',
    voiceKeywords: ['swahili', 'kiswahili'],
    jarvisGreeting: 'Mwongozo wa ClearWay uko tayari kwa Kiswahili. Nitakueleza vizuizi na njia salama mara moja.',
  },
  {
    code: 'am-ET',
    name: 'Amharic',
    nativeLabel: 'አማርኛ (Amharic)',
    voiceKeywords: ['amharic', 'አማርኛ'],
    jarvisGreeting: 'ClearWay በአማርኛ ዝግጁ ነው። ከፊት ያሉ ነገሮችን እና ደህንነቱ የተጠበቀ መንገድ ወዲያውኑ እነግርዎታለሁ።',
  },
  {
    code: 'yo-NG',
    name: 'Yoruba',
    nativeLabel: 'Yorùbá (Yoruba)',
    voiceKeywords: ['yoruba', 'yorùbá'],
    jarvisGreeting: 'ClearWay ti ṣetan ni ede Yorùbá. Emi yoo sọ ohun ti o wa niwaju ati ọna ti o dara julọ fun ọ.',
  },
  {
    code: 'ha-NG',
    name: 'Hausa',
    nativeLabel: 'Hausa',
    voiceKeywords: ['hausa'],
    jarvisGreeting: 'Jagoran ClearWay yana shirye da Hausa. Zan sanar da kai abubuwan da ke gaba da hanya mafi aminci.',
  },
  {
    code: 'zu-ZA',
    name: 'Zulu',
    nativeLabel: 'isiZulu (Zulu)',
    voiceKeywords: ['zulu', 'isizulu'],
    jarvisGreeting: 'Umgqashi we-ClearWay usulungele ngesiZulu. Ngizokwazisa ngezithiyo nendlela ephephile ngokushesha.',
  },
  {
    code: 'af-ZA',
    name: 'Afrikaans',
    nativeLabel: 'Afrikaans',
    voiceKeywords: ['afrikaans'],
    jarvisGreeting: 'ClearWay is gereed in Afrikaans. Ek sal hindernisse en die veiligste roete dadelik aankondig.',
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
  if (code === 'bho-IN') return 'hi-IN';
  return code;
}
