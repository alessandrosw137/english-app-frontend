const fs = require('fs');
const path = require('path');

const NEW_VOCAB = [
  // 1. Phrasal Verbs & Idioms (Valor y Esfuerzo)
  {
    targetModule: 'phrasal_verbs',
    term: "I worked up the courage to...",
    pron: "/aɪ wɜːrkt ʌp ðə ˈkɜːr.ɪdʒ tuː/",
    meaning: "Tomé valor para... (Reunir el coraje para afrontar una situación difícil)",
    example: "I worked up the courage to talk to her.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'phrasal_verbs',
    term: "I mustered up the courage to...",
    pron: "/aɪ ˈmʌs.tɚd ʌp ðə ˈkɜːr.ɪdʒ tuː/",
    meaning: "Reuní el valor para... (Armarse de valor ante un gran reto)",
    example: "I mustered up the courage to ask for a promotion.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'phrasal_verbs',
    term: "I plucked up the courage to...",
    pron: "/aɪ plʌkt ʌp ðə ˈkɜːr.ɪdʒ tuː/",
    meaning: "Junté valor para... (Vencer la timidez y dar el paso al frente)",
    example: "She plucked up the courage to speak in public.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'native_idioms',
    term: "Slow but steady wins the race",
    pron: "/sloʊ bʌt ˈsted.i wɪnz ðə reɪs/",
    meaning: "Lento pero seguro (La constancia y el esfuerzo continuo superan a la prisa)",
    example: "Keep practicing daily; slow but steady wins the race.",
    category: "Idiom"
  },

  // 2. Obstáculos y Superación
  {
    targetModule: 'phrasal_verbs',
    term: "Hold back / Hinder",
    pron: "/hoʊld bæk / ˈhɪn.dɚ/",
    meaning: "Retroceder / Frenar (Contener el avance o dificultar el progreso)",
    example: "Don't let fear hold back or hinder your dreams.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'difficult_verbs',
    term: "Overcome",
    pron: "/ˌoʊ.vɚˈkʌm/",
    meaning: "Superar (Vencer obstáculos, miedos o dificultades)",
    example: "She overcame every obstacle and achieved her diploma.",
    category: "Verbo"
  },
  {
    targetModule: 'phrasal_verbs',
    term: "Get past",
    pron: "/ɡet pæst/",
    meaning: "Dejar pasar, dejarlo atrás (Superar un tropiezo o bloqueo mental)",
    example: "You need to get past this disappointment and keep moving forward.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'nouns',
    targetFallback: 'toefl_academic',
    term: "Setback",
    pron: "/ˈset.bæk/",
    meaning: "Retroceso / Contratiempo / Tropezón (Dificultad o retraso inesperado)",
    example: "It was just a setback; keep your head up and try again.",
    category: "Sustantivo"
  },
  {
    targetModule: 'collocations',
    term: "Weak link",
    pron: "/wiːk lɪŋk/",
    meaning: "El eslabón más débil / El punto débil (La parte más vulnerable del equipo)",
    example: "He's the weak link of the team, so we must support him to improve.",
    category: "Collocation"
  },
  {
    targetModule: 'nouns',
    targetFallback: 'business_tech',
    term: "Roadblock",
    pron: "/ˈroʊd.blɑːk/",
    meaning: "Obstáculo / Traba (Bloqueo o impedimento en el camino)",
    example: "We hit a legal roadblock during the contract negotiations.",
    category: "Sustantivo"
  },
  {
    targetModule: 'nouns',
    targetFallback: 'difficult_verbs',
    term: "Lack",
    pron: "/læk/",
    meaning: "Falta (de algo) / Carencia o escasez de un recurso importante",
    example: "Her lack of experience was compensated by her determination.",
    category: "Sustantivo"
  },

  // 3. Relaciones y Emociones
  {
    targetModule: 'nouns',
    targetFallback: 'travel_survival',
    term: "Bloodline",
    pron: "/ˈblʌd.laɪn/",
    meaning: "Descendencia / Linaje (Historia y sucesión familiar)",
    example: "He takes great pride in honoring his ancient family bloodline.",
    category: "Sustantivo"
  },
  {
    targetModule: 'phrasal_verbs',
    term: "Split up",
    pron: "/splɪt ʌp/",
    meaning: "Separarse (Terminar una relación sentimental o dividirse un grupo)",
    example: "The couple decided to split up after years of growing apart.",
    category: "Phrasal Verb"
  },
  {
    targetModule: 'power_adjectives',
    term: "Wholesome",
    pron: "/ˈhoʊl.səm/",
    meaning: "Tierno / Íntegro (Saludable, puro y reconfortante para el espíritu)",
    example: "It was a wholesome family movie that left everyone smiling.",
    category: "Adjetivo"
  },
  {
    targetModule: 'difficult_verbs',
    term: "Longing / To long",
    pron: "/ˈlɑːŋ.ɪŋ / tuː lɑːŋ/",
    meaning: "Extrañar (a alguien) / Anhelar (Sentir un deseo profundo o añoranza)",
    example: "I long to return home; the longing grew stronger every day.",
    category: "Verbo"
  },

  // 4. Descriptivos y Acciones
  {
    targetModule: 'power_adjectives',
    term: "Hoarsely",
    pron: "/ˈhɔːrs.li/",
    meaning: "Con voz ronca (Hablar de manera áspera o quebrada por cansancio o emoción)",
    example: "'I can't talk right now,' he whispered hoarsely.",
    category: "Adjetivo"
  },
  {
    targetModule: 'phrasal_verbs',
    targetFallback: 'collocations',
    term: "Rip off",
    pron: "/rɪp ɔːf/",
    meaning: "Estafar / Cobro abusivo (Precio excesivo o robo descarado)",
    example: "Paying ten dollars for bottled water is an absolute rip off.",
    category: "Phrasal Verb"
  }
];

// 1. UPDATE data/dictionary.json
console.log('1. Actualizando data/dictionary.json...');
const dictPath = path.join(__dirname, '..', 'data', 'dictionary.json');
const dict = JSON.parse(fs.readFileSync(dictPath, 'utf8'));

if (!dict.categories) dict.categories = {};
if (!dict.modules) dict.modules = {};
if (!Array.isArray(dict.all)) dict.all = [];

let addedToDict = 0;
NEW_VOCAB.forEach(item => {
  const modKey = dict.categories[item.targetModule] ? item.targetModule : (item.targetFallback || 'phrasal_verbs');
  const catList = dict.categories[modKey] = dict.categories[modKey] || [];
  const modObj = dict.modules[modKey];
  const modItems = (modObj && Array.isArray(modObj.items)) ? modObj.items : null;

  const existingInCat = catList.find(x => (x.term || x.word || '').toLowerCase() === item.term.toLowerCase());
  const entry = {
    term: item.term,
    word: item.term,
    pron: item.pron,
    ipa: item.pron,
    meaning: item.meaning,
    translation: item.meaning,
    example: item.example,
    category: item.category
  };

  if (!existingInCat) {
    catList.unshift(entry);
    if (modItems) {
      modItems.unshift(entry);
      modObj.total = modItems.length;
    }
    dict.all.unshift(entry);
    addedToDict++;
  } else {
    // Update existing
    Object.assign(existingInCat, entry);
    if (modItems) {
      const existingInMod = modItems.find(x => (x.term || x.word || '').toLowerCase() === item.term.toLowerCase());
      if (existingInMod) Object.assign(existingInMod, entry);
    }
    const existingInAll = dict.all.find(x => (x.term || x.word || '').toLowerCase() === item.term.toLowerCase());
    if (existingInAll) Object.assign(existingInAll, entry);
  }
});

dict.lastUpdated = new Date().toISOString();
fs.writeFileSync(dictPath, JSON.stringify(dict, null, 2), 'utf8');
console.log(`data/dictionary.json actualizado con éxito. Entradas agregadas/actualizadas: ${addedToDict}. Total general: ${dict.all.length}`);

// 2. UPDATE master_data.js NEW_USER_VOCAB
console.log('2. Actualizando master_data.js...');
const masterDataPath = path.join(__dirname, '..', 'master_data.js');
let masterDataContent = fs.readFileSync(masterDataPath, 'utf8');

// Buscamos dónde insertar en NEW_USER_VOCAB
NEW_VOCAB.forEach(item => {
  const targetMod = (item.targetModule === 'nouns') ? 'false_friends' : item.targetModule;
  const itemJson = `      { term: ${JSON.stringify(item.term)}, pron: ${JSON.stringify(item.pron)}, category: ${JSON.stringify(item.category)}, meaning: ${JSON.stringify(item.meaning)}, example: ${JSON.stringify(item.example)} },\n`;
  
  // Buscar la clave en NEW_USER_VOCAB: targetMod: [
  const pattern = new RegExp(`(${targetMod}:\\s*\\[)`);
  if (pattern.test(masterDataContent)) {
    // Verificar si ya existe en el archivo
    if (!masterDataContent.includes(JSON.stringify(item.term))) {
      masterDataContent = masterDataContent.replace(pattern, `$1\n${itemJson}`);
      console.log(`Insertado ${item.term} en NEW_USER_VOCAB.${targetMod}`);
    }
  }
});

fs.writeFileSync(masterDataPath, masterDataContent, 'utf8');
console.log('master_data.js actualizado con éxito.');

// 3. UPDATE js/world3d_dictionaries.js
console.log('3. Actualizando js/world3d_dictionaries.js...');
const w3dDictPath = path.join(__dirname, '..', 'js', 'world3d_dictionaries.js');
if (fs.existsSync(w3dDictPath)) {
  let w3dContent = fs.readFileSync(w3dDictPath, 'utf8');
  NEW_VOCAB.forEach(item => {
    if (!w3dContent.includes(JSON.stringify(item.term))) {
      const entryObj = `  {\n    "term": ${JSON.stringify(item.term)},\n    "pron": ${JSON.stringify(item.pron)},\n    "meaning": ${JSON.stringify(item.meaning)},\n    "example": ${JSON.stringify(item.example)}\n  },\n`;
      if (item.category === 'Phrasal Verb' && w3dContent.includes('const PHRASAL_VERBS_A_Z = [')) {
        w3dContent = w3dContent.replace('const PHRASAL_VERBS_A_Z = [', 'const PHRASAL_VERBS_A_Z = [\n' + entryObj);
      } else if (w3dContent.includes('const COLLOQUIAL_VOCABULARY = [')) {
        w3dContent = w3dContent.replace('const COLLOQUIAL_VOCABULARY = [', 'const COLLOQUIAL_VOCABULARY = [\n' + entryObj);
      }
    }
  });
  fs.writeFileSync(w3dDictPath, w3dContent, 'utf8');
  console.log('js/world3d_dictionaries.js actualizado con éxito.');
}

console.log('Fase 1 de actualización de vocabulario completada.');
