const WORD_DICTIONARY: Record<string, string> = {
  // Common Bengali & Indian first names
  AARAV: 'আরভ',
  ABHIJIT: 'অভিজিৎ',
  ABHIK: 'অভীক',
  ABHINAV: 'অভিনব',
  ABHIRUP: 'অভিরূপ',
  ABIR: 'আবীর',
  ADITI: 'অদিতি',
  ADITYA: 'আদিত্য',
  ADRIJA: 'অদ্রিজা',
  AGNI: 'অগ্নি',
  AHANA: 'অহনা',
  AJOY: 'অজয়',
  AKASH: 'আকাশ',
  AMIT: 'অমিত',
  AMRITA: 'অমৃতা',
  ANANYA: 'অনন্যা',
  ANIK: 'অনীক',
  ANIKET: 'অনিকেত',
  ANINDITA: 'অনিন্দিতা',
  ANIRBAN: 'অনির্বাণ',
  ANIRUDDHA: 'অনিরুদ্ধ',
  ANISHA: 'অনীশা',
  ANKIT: 'অঙ্কিত',
  ANKITA: 'অঙ্কিতা',
  ANKUR: 'অঙ্কুর',
  ANUSHKA: 'অনুষ্কা',
  ANWESHA: 'অন্বেষা',
  APARNA: 'অপর্ণা',
  ARGHYA: 'অর্ঘ্য',
  ARINDAM: 'অরিন্দম',
  ARITRA: 'অরিত্র',
  ARJUN: 'অর্জুন',
  ARKA: 'অর্ক',
  ARNAB: 'অর্ণব',
  ARPITA: 'অর্পিতা',
  ARUNDHATI: 'অরুন্ধতী',
  ARYAN: 'আর্যন',
  ASHIM: 'অসীম',
  ASHIS: 'আশিস',
  ASHISH: 'আশিস',
  ASHOK: 'অশোক',
  ARUN: 'অরুণ',
  ATANU: 'অতনু',
  AVIK: 'অভীক',
  AYAN: 'অয়ন',
  AYANTIKA: 'অয়ন্তিকা',
  AYUSH: 'আয়ুষ',
  AYUSHI: 'আয়ুষী',
  BARSHA: 'বর্ষা',
  BARUN: 'বরুণ',
  BASABI: 'বাসবী',
  BHASKAR: 'ভাস্কর',
  BIKASH: 'বিকাশ',
  BIMAL: 'বিমল',
  BIPLAB: 'বিপ্লব',
  BISWAJIT: 'বিশ্বজিৎ',
  BRISTI: 'বৃষ্টি',
  CHANDAN: 'চন্দন',
  CHANDRIMA: 'চন্দ্রিমা',
  DEB: 'দেব',
  DEBABRATA: 'দেবব্রত',
  DEBANJALI: 'দেবাঞ্জলি',
  DEBASISH: 'দেবাশিস',
  DEBDUTTA: 'দেবদত্ত',
  DEBJIT: 'দেবজিৎ',
  DEBLINA: 'দেবলীনা',
  DEEP: 'দীপ',
  DEEPAK: 'দীপক',
  DIP: 'দীপ',
  DIPAN: 'দীপন',
  DIPANKAR: 'দীপঙ্কর',
  DISHA: 'দিশা',
  DIYA: 'দিয়া',
  DOLA: 'দোলা',
  GARGI: 'গার্গী',
  GAURAV: 'গৌরব',
  GOURAB: 'গৌরব',
  HRIDOY: 'হৃদয়',
  INDRANIL: 'ইন্দ্রনীল',
  IPSITA: 'ঈপ্সিতা',
  ISHAN: 'ঈশান',
  ISHANI: 'ঈশানী',
  ISHITA: 'ঈশিতা',
  JAYA: 'জয়া',
  JOY: 'জয়',
  JOYDEEP: 'জয়দীপ',
  KABIR: 'কবীর',
  KAJAL: 'কাজল',
  KAKALI: 'কাকলি',
  KALYAN: 'কল্যাণ',
  KALYANI: 'কল্যাণী',
  KAMAL: 'কমল',
  KAUSHIK: 'কৌশিক',
  KOEL: 'কোয়েল',
  KOUSHIK: 'কৌশিক',
  KRISHNA: 'কৃষ্ণ',
  KUNTAL: 'কুন্তল',
  MADHUMITA: 'মধুমিতা',
  MAINAK: 'মৈনাক',
  MALAY: 'মলয়',
  MANAS: 'মানস',
  MANISH: 'মনীষ',
  MAUSUMI: 'মৌসুমী',
  MEERA: 'মীরা',
  MIRA: 'মীরা',
  MITHUN: 'মিঠুন',
  MOUMITA: 'মৌমিতা',
  MOUSUMI: 'মৌসুমী',
  MRINAL: 'মৃণাল',
  NABANITA: 'নবনীতা',
  NANDINI: 'নন্দিনী',
  NEEL: 'নীল',
  NEHA: 'নেহা',
  NILADRI: 'নীলাদ্রি',
  NILANJANA: 'নীলাঞ্জনা',
  NILOY: 'নিলয়',
  NIRUPAM: 'নিরুপম',
  NITA: 'নীতা',
  PALLAB: 'পল্লব',
  PALLABI: 'পল্লবী',
  PAROMITA: 'পারমিতা',
  PARTHA: 'পার্থ',
  PAYEL: 'পায়েল',
  PIYALI: 'পিয়ালী',
  POOJA: 'পূজা',
  PRADIP: 'প্রদীপ',
  PRANAB: 'প্রণব',
  PRATAP: 'প্রতাপ',
  PRATIK: 'প্রতীক',
  PRITHA: 'পৃথা',
  PRIYA: 'প্রিয়া',
  PRIYANKA: 'প্রিয়াঙ্কা',
  PROSENJIT: 'প্রসেনজিৎ',
  PUJA: 'পূজা',
  PURNIMA: 'পূর্ণিমা',
  RAHUL: 'রাহুল',
  RAJ: 'রাজ',
  RAJA: 'রাজা',
  RAJDEEP: 'রাজদীপ',
  RAJESH: 'রাজেশ',
  RAJIB: 'রাজীব',
  RAKESH: 'রাকেশ',
  RANA: 'রানা',
  RANI: 'রাণী',
  RATAN: 'রতন',
  RAVI: 'রবি',
  RIDDHI: 'ঋদ্ধি',
  RIMI: 'রিমি',
  RINKU: 'রিঙ্কু',
  RISHABH: 'ঋষভ',
  RITAM: 'ঋতম',
  RITU: 'ঋতু',
  RIYA: 'রিয়া',
  ROHAN: 'রোহন',
  ROHIT: 'রোহিত',
  ROSHNI: 'রোশনি',
  RUMKI: 'রুমকি',
  RUPA: 'রূপা',
  RUPAM: 'রূপম',
  SABI: 'সাবী',
  SABYASACHI: 'সব্যসাচী',
  SACHIN: 'শচীন',
  SAGAR: 'সাগর',
  SAHELI: 'সহেলি',
  SAIKAT: 'সৈকত',
  SAMIR: 'সমীর',
  SAMRAT: 'সম্রাট',
  SANCHITA: 'সঞ্চিতা',
  SANDIP: 'সন্দীপ',
  SANGITA: 'সঙ্গীতা',
  SANJOY: 'সঞ্জয়',
  SANTANU: 'শান্তনু',
  SAPTADIPA: 'সপ্তদীপা',
  SAPTARSHI: 'সপ্তর্ষি',
  SATYAJIT: 'সত্যজিৎ',
  SAURAV: 'সৌরভ',
  SAYAN: 'সায়ন',
  SAYANTAN: 'সায়ন্তন',
  SAYANTANI: 'সায়ন্তনী',
  SHAMPA: 'শম্পা',
  SHANTANU: 'শান্তনু',
  SHILPA: 'শিল্পা',
  SHILPI: 'শিল্পী',
  SHREYA: 'শ্রেয়া',
  SHREYASHI: 'শ্রেয়সী',
  SHUBHAM: 'শুভম',
  SHUBHANKAR: 'শুভঙ্কর',
  SHUVAM: 'শুভম',
  SIBANI: 'শিবানী',
  SIDDHARTHA: 'সিদ্ধার্থ',
  SNEHA: 'স্নেহা',
  SOHAM: 'সোহম',
  SOHINI: 'সোহিনী',
  SOMNATH: 'সোমনাথ',
  SONALI: 'সোনালী',
  SOUMIK: 'সৌমিক',
  SOUMYA: 'সৌম্য',
  SOUMYAJIT: 'সৌম্যজিৎ',
  SOURAV: 'সৌরভ',
  SOURISH: 'সৌরিশ',
  SOVAN: 'শোভন',
  SRABANI: 'শ্রাবণী',
  SREEJA: 'শ্রীজা',
  SRIJA: 'শ্রীজা',
  SRIJAN: 'সৃজন',
  SRIJITA: 'সৃজিতা',
  SRISTI: 'সৃষ্টি',
  SUBHA: 'শুভ',
  SUBHAJIT: 'শুভজিৎ',
  SUBHAM: 'শুভম',
  SUBHANKAR: 'শুভঙ্কর',
  SUBHASH: 'সুভাষ',
  SUBRATA: 'সুব্রত',
  SUBRATO: 'সুব্রত',
  SUCHITRA: 'সুচিত্রা',
  SUDIP: 'সুদীপ',
  SUDIPTA: 'সুদীপ্ত',
  SUJAY: 'সুজয়',
  SUJOY: 'সুজয়',
  SUKANTA: 'সুকান্ত',
  SUMAN: 'সুমন',
  SUMANA: 'সুমনা',
  SUMIT: 'সুমিত',
  SUMITRA: 'সুমিত্রা',
  SUNANDA: 'সুনন্দা',
  SUPRIYA: 'সুপ্রিয়া',
  SURAJIT: 'সুরজিৎ',
  SUSMITA: 'সুস্মিতা',
  SUTAPA: 'সুতপা',
  SWAGATA: 'স্বাগতা',
  SWAPNA: 'স্বপ্না',
  SWARUP: 'স্বরূপ',
  SWATI: 'স্বাতী',
  TAMAL: 'তমাল',
  TANIA: 'তানিয়া',
  TANMOY: 'তন্ময়',
  TANUSHREE: 'তনুশ্রী',
  TAPAS: 'তাপস',
  TARUN: 'তরুণ',
  TATHAGATA: 'তথাগত',
  TIASHA: 'তিয়াশা',
  TINA: 'টিনা',
  TITLI: 'তিতলি',
  TRISHA: 'তৃষা',
  TUHIN: 'তুহিন',
  TUMPA: 'টুম্পা',
  UDAY: 'উদয়',
  UJJWAL: 'উজ্জ্বল',
  UPASANA: 'উপাসনা',
  UTPAL: 'উৎপল',

  // Common Bengali & Indian surnames
  ADHIKARI: 'অধিকারী',
  ADHIKARY: 'অধিকারী',
  BAGCHI: 'বাগচী',
  BAIRAGI: 'বৈরাগী',
  BANDYOPADHYAY: 'বন্দ্যোপাধ্যায়',
  BANERJEE: 'ব্যানার্জি',
  BANIK: 'বণিক',
  BARMAN: 'বর্মন',
  BASU: 'বসু',
  BHADURI: 'ভাদুড়ী',
  BHATTACHARJEE: 'ভট্টাচার্য',
  BHATTACHARYA: 'ভট্টাচার্য',
  BHOWMICK: 'ভৌমিক',
  BHOWMIK: 'ভৌমিক',
  BISWAS: 'বিশ্বাস',
  BOSE: 'বোস',
  CHAKRABORTY: 'চক্রবর্তী',
  CHAKRAVORTY: 'চক্রবর্তী',
  CHANDA: 'চন্দ',
  CHATTERJEE: 'চ্যাটার্জি',
  CHATTOPADHYAY: 'চট্টোপাধ্যায়',
  CHAUDHURY: 'চৌধুরী',
  CHOWDHURY: 'চৌধুরী',
  DAS: 'দাস',
  DASGUPTA: 'দাশগুপ্ত',
  DATTA: 'দত্ত',
  DE: 'দে',
  DEBNATH: 'দেবনাথ',
  DEY: 'দে',
  DHAR: 'ধর',
  DUTTA: 'দত্ত',
  GANGULY: 'গাঙ্গুলি',
  GANGOPADHYAY: 'গঙ্গোপাধ্যায়',
  GHOSH: 'ঘোষ',
  GHOSHAL: 'ঘোষাল',
  GOSWAMI: 'গোস্বামী',
  GUHA: 'গুহ',
  GUPTA: 'গুপ্ত',
  HALDAR: 'হালদার',
  HALDER: 'হালদার',
  JANA: 'জানা',
  KAR: 'কর',
  KARMAKAR: 'কর্মকার',
  KHAN: 'খান',
  KUNDU: 'কুণ্ডু',
  LAHIRI: 'লাহিড়ী',
  MAITI: 'মাইতি',
  MAITY: 'মাইতি',
  MAJUMDAR: 'মজুমদার',
  MAJUMDER: 'মজুমদার',
  MALLICK: 'মল্লিক',
  MANDAL: 'মণ্ডল',
  MANNA: 'মান্না',
  MAZUMDAR: 'মজুমদার',
  MEHTA: 'মেহতা',
  MISHRA: 'মিশ্র',
  MISRA: 'মিশ্র',
  MITRA: 'মিত্র',
  MONDAL: 'মণ্ডল',
  MUKHERJEE: 'মুখার্জি',
  MUKHOPADHYAY: 'মুখোপাধ্যায়',
  NAG: 'নাগ',
  NAIR: 'নায়ার',
  NANDI: 'নন্দী',
  NANDY: 'নন্দী',
  NASKAR: 'নস্কর',
  NATH: 'নাথ',
  PAL: 'পাল',
  PANDA: 'পণ্ডা',
  PATRA: 'পাত্র',
  PAUL: 'পল',
  PODDAR: 'পোদ্দার',
  PRAMANIK: 'প্রামাণিক',
  PURKAYASTHA: 'পুরকায়স্থ',
  RAKSHIT: 'রক্ষিত',
  RAY: 'রায়',
  ROY: 'রায়',
  ROYCHOWDHURY: 'রায়চৌধুরী',
  SAHA: 'সাহা',
  SAMANTA: 'সামন্ত',
  SANYAL: 'সান্যাল',
  SARKAR: 'সরকার',
  SEN: 'সেন',
  SENGUPTA: 'সেনগুপ্ত',
  SHARMA: 'শর্মা',
  SHIL: 'শীল',
  SIL: 'শীল',
  SINGHA: 'সিংহ',
  SINHA: 'সিনহা',
  SUR: 'সুর',
  TALUKDAR: 'তালুকদার',
  THAKUR: 'ঠাকুর',
  TRIPATHI: 'ত্রিপাঠী',
  VERMA: 'বর্মা',
};

const INITIAL_VOWELS: [string, string][] = [
  ['AA', 'আ'],
  ['EE', 'ঈ'],
  ['II', 'ঈ'],
  ['OO', 'ঊ'],
  ['UU', 'ঊ'],
  ['OI', 'ঐ'],
  ['AI', 'ঐ'],
  ['OU', 'ঔ'],
  ['AU', 'ঔ'],
  ['RI', 'ঋ'],
  ['A', 'অ'],
  ['I', 'ই'],
  ['U', 'উ'],
  ['E', 'এ'],
  ['O', 'ও'],
];

const VOWEL_SIGNS: [string, string][] = [
  ['AA', 'া'],
  ['EE', 'ী'],
  ['II', 'ী'],
  ['OO', 'ূ'],
  ['UU', 'ূ'],
  ['OI', 'ৈ'],
  ['AI', 'ৈ'],
  ['OU', 'ৌ'],
  ['AU', 'ৌ'],
  ['RI', 'ৃ'],
  ['A', 'া'],
  ['I', 'ি'],
  ['U', 'ু'],
  ['E', 'ে'],
  ['O', 'ো'],
];

const CONSONANTS: [string, string][] = [
  ['KSH', 'ক্ষ'],
  ['CHH', 'ছ'],
  ['NGG', 'ঙ্গ'],
  ['KH', 'খ'],
  ['GH', 'ঘ'],
  ['NG', 'ং'],
  ['CH', 'চ'],
  ['JH', 'ঝ'],
  ['TH', 'থ'],
  ['DH', 'ধ'],
  ['PH', 'ফ'],
  ['BH', 'ভ'],
  ['SH', 'শ'],
  ['RH', 'ঢ়'],
  ['NY', 'ঞ'],
  ['K', 'ক'],
  ['G', 'গ'],
  ['C', 'ক'],
  ['J', 'জ'],
  ['Z', 'জ'],
  ['T', 'ত'],
  ['D', 'দ'],
  ['N', 'ন'],
  ['P', 'প'],
  ['F', 'ফ'],
  ['B', 'ব'],
  ['V', 'ভ'],
  ['M', 'ম'],
  ['Y', 'য'],
  ['R', 'র'],
  ['L', 'ল'],
  ['W', 'ব'],
  ['S', 'স'],
  ['H', 'হ'],
  ['Q', 'ক'],
  ['X', 'ক্স'],
];

function matchPrefix(
  str: string,
  index: number,
  table: [string, string][]
): { key: string; val: string } | null {
  for (const [key, val] of table) {
    if (str.startsWith(key, index)) {
      return { key, val };
    }
  }
  return null;
}

function transliterateWord(rawWord: string): string {
  const word = rawWord.toUpperCase().replace(/[^A-Z]/g, '');
  if (!word) return rawWord;

  if (WORD_DICTIONARY[word]) {
    return WORD_DICTIONARY[word];
  }

  let out = '';
  let i = 0;
  let afterConsonant = false;

  while (i < word.length) {
    // Handle common "-OY" / "-AY" endings naturally (e.g., TANMOY, BIJOY, UDAY)
    if (i === word.length - 2 && (word.endsWith('OY') || word.endsWith('AY'))) {
      if (word[i] === 'A' && afterConsonant) {
        out += 'য়';
      } else {
        out += 'য়';
      }
      i += 2;
      afterConsonant = false;
      continue;
    }

    // Check consonant match
    const cons = matchPrefix(word, i, CONSONANTS);
    if (cons) {
      // Handle consonant conjuncts when two consonants appear back-to-back
      if (afterConsonant) {
        if (cons.key === 'Y') {
          out += '্য';
          i += cons.key.length;
          afterConsonant = true;
          continue;
        }
        if (cons.key === 'R') {
          out += '্র';
          i += cons.key.length;
          afterConsonant = true;
          continue;
        }
        // Only join with hasant when followed by another letter (avoid trailing hasant)
        if (i + cons.key.length < word.length || word[i - 1] === 'N') {
          out += '্' + cons.val;
        } else {
          out += cons.val;
        }
      } else {
        out += cons.val;
      }
      i += cons.key.length;
      afterConsonant = true;
      continue;
    }

    // Check vowel match
    const vowel = afterConsonant
      ? matchPrefix(word, i, VOWEL_SIGNS)
      : matchPrefix(word, i, INITIAL_VOWELS);

    if (vowel) {
      // Single 'A' between consonants in the middle of a multi-syllable word
      // often represents inherent vowel 'অ' (e.g., KAMAL -> কমল, RATAN -> রতন)
      if (
        afterConsonant &&
        vowel.key === 'A' &&
        i > 1 &&
        i < word.length - 1
      ) {
        // Keep inherent vowel (no explicit া) unless followed by another vowel
        const nextIsCons = matchPrefix(word, i + 1, CONSONANTS);
        if (nextIsCons && i + 1 + nextIsCons.key.length === word.length) {
          i += 1;
          afterConsonant = false;
          continue;
        }
      }

      out += vowel.val;
      i += vowel.key.length;
      afterConsonant = false;
      continue;
    }

    // Fallback for unexpected chars
    out += word[i];
    i += 1;
    afterConsonant = false;
  }

  return out;
}

export function transliterateEnglishNameToBengali(input: string): string {
  if (!input.trim()) return '';
  return input
    .split(/(\s+)/)
    .map((token) => (/^\s+$/.test(token) ? token : transliterateWord(token)))
    .join('');
}
