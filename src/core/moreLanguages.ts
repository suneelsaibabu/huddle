/** Languages Claude can translate the app into, each with its own name for itself. The five in language.ts are built in. */
export const moreLanguages: { id: string; name: string; english: string }[] = `
af-ZA Afrikaans Afrikaans|sq-AL Shqip Albanian|am-ET አማርኛ Amharic|ar-SA العربية Arabic|hy-AM Հայերեն Armenian|as-IN অসমীয়া Assamese|az-AZ Azərbaycanca Azerbaijani
eu-ES Euskara Basque|be-BY Беларуская Belarusian|bn-BD বাংলা Bengali|bs-BA Bosanski Bosnian|bg-BG Български Bulgarian|my-MM မြန်မာ Burmese|ca-ES Català Catalan
zh-CN 简体中文 Chinese (Simplified)|zh-TW 繁體中文 Chinese (Traditional)|hr-HR Hrvatski Croatian|cs-CZ Čeština Czech|da-DK Dansk Danish|nl-NL Nederlands Dutch
et-EE Eesti Estonian|fil-PH Filipino Filipino|fi-FI Suomi Finnish|fr-FR Français French|gl-ES Galego Galician|ka-GE ქართული Georgian|de-DE Deutsch German|el-GR Ελληνικά Greek
gu-IN ગુજરાતી Gujarati|ht-HT Kreyòl Haitian Creole|ha-NG Hausa Hausa|he-IL עברית Hebrew|hu-HU Magyar Hungarian|is-IS Íslenska Icelandic|ig-NG Igbo Igbo|id-ID Indonesia Indonesian
ga-IE Gaeilge Irish|ja-JP 日本語 Japanese|jv-ID Jawa Javanese|kn-IN ಕನ್ನಡ Kannada|kk-KZ Қазақша Kazakh|km-KH ខ្មែរ Khmer|rw-RW Kinyarwanda Kinyarwanda|ko-KR 한국어 Korean
ku-TR Kurdî Kurdish|ky-KG Кыргызча Kyrgyz|lo-LA ລາວ Lao|lv-LV Latviešu Latvian|lt-LT Lietuvių Lithuanian|mk-MK Македонски Macedonian|ms-MY Melayu Malay|ml-IN മലയാളം Malayalam
mr-IN मराठी Marathi|mn-MN Монгол Mongolian|ne-NP नेपाली Nepali|nb-NO Norsk Norwegian|or-IN ଓଡ଼ିଆ Odia|ps-AF پښتو Pashto|fa-IR فارسی Persian|pl-PL Polski Polish|pt-BR Português Portuguese
pa-IN ਪੰਜਾਬੀ Punjabi|ro-RO Română Romanian|ru-RU Русский Russian|sr-RS Српски Serbian|sd-PK سنڌي Sindhi|si-LK සිංහල Sinhala|sk-SK Slovenčina Slovak|sl-SI Slovenščina Slovenian
so-SO Soomaali Somali|sw-KE Kiswahili Swahili|sv-SE Svenska Swedish|tg-TJ Тоҷикӣ Tajik|ta-IN தமிழ் Tamil|th-TH ไทย Thai|ti-ET ትግርኛ Tigrinya|tr-TR Türkçe Turkish|tk-TM Türkmençe Turkmen
uk-UA Українська Ukrainian|ur-PK اردو Urdu|uz-UZ Oʻzbekcha Uzbek|vi-VN Việt Vietnamese|cy-GB Cymraeg Welsh|xh-ZA isiXhosa Xhosa|yo-NG Yorùbá Yoruba|zu-ZA isiZulu Zulu
`.trim().split(/[|\n]/).map((line) => {
  const [id, name, ...english] = line.split(' ');
  return { id, name, english: english.join(' ') };
});
