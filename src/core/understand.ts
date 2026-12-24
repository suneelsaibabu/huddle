// Works out what a request in Telugu, Hindi, Spanish or Italian asks for, in its own script or in English letters.
// It looks for known words, so it handles short everyday requests. Claude handles anything longer.
import { chatCommandIn, type ChatCommand } from './chatCommands.ts';
import { isBuiltIn, type BuiltInLanguage, type Language } from './language.ts';
import type { Trip } from './rides.ts';

type Token = { raw: string; plain: string };

/** Drops accents and joining marks, so "película" and "pelicula" match. */
export const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u093c\u200b-\u200d]/g, '').normalize('NFC');
export const tokensOf = (text: string): Token[] => text.replace(/^\s*@ai\b/i, '').split(/[\s.,?!¿¡;:"“”()।'’]+/).filter(Boolean).map((raw) => ({ raw, plain: fold(raw) }));

/** Words separated by spaces. A star matches any ending. */
export function matcher(list: string) {
  const items = fold(list).split(/\s+/).filter(Boolean);
  const whole = new Set(items.filter((item) => !item.endsWith('*')));
  const starts = items.filter((item) => item.endsWith('*')).map((item) => item.slice(0, -1));
  return ({ plain }: Token) => whole.has(plain) || starts.some((start) => plain.startsWith(start));
}

const is = {
  eats: matcher('eats ఈట్స్* ईट्स'),
  ride: matcher('uber taxi* cab ఉబర్* ఊబర్* టాక్సీ* టాక్సి* ట్యాక్సీ* క్యాబ్* उबर* उबेर* ऊबर* टैक्सी* कैब*'),
  movie: matcher('movie* film films filme* cinema* sinima* cine pelicula* ticket* entradas boletos bigliett* సినిమా* మూవీ* టికెట్* టిక్కెట్* फिल्म* मूवी* सिनेमा* टिकट*'),
  event: matcher('concert concerts concierto* concerto concerti conciertos festival* evento* eventi కచేరీ* కాన్సర్ట్* ఈవెంట్* कॉन्सर्ट* कंसर्ट* इवेंट*'),
  food: matcher('food dinner lunch pizza* comida cena cenar almuerzo cibo pranzo mangiare khana khaana bhojan bhojanam annam tindi ఫుడ్* డిన్నర్* లంచ్* భోజన* అన్నం తిండి* పిజ్జా* खाना खाने भोजन डिनर लंच फूड पिज्जा* पिज़्ज़ा*'),
  pizza: matcher('pizza* పిజ్జా* पिज्जा* पिज़्ज़ा*'),
  healthy: matcher('salad* ensalada* insalata* సలాడ్* सलाद*'),
  thai: matcher('thai* tailandes* థాయ్* थाई*'),
  chat: matcher('chat* conversacion* conversazion* చాట్* चैट*'),
  find: matcher('ekkada* kahan kahaan kaha donde dove dov vetuku* vethuku* busca* buscar trova* cerca* dhoondo dhundo chupinchu* choopinchu* dikhao muestra* mostra* abre abrir apri kholo open show find where ఎక్కడ* వెతుకు* చూపించ* చూపిం* తెరువు कहाँ कहां खोजो ढूंढो ढूँढो दिखाओ खोलो'),
  archive: matcher('archive archived archiv* ఆర్కైవ్* ఆర్చివ్* आर्काइव* आर्चीव*'),
  unarchive: matcher('unarchive* desarchiv* ripristin* అన్ఆర్కైవ్* अनआर्काइव*'),
  back: matcher('back wapas vapas vaapas tirigi venakki malli devuelve* regresa* recupera* saca* quita* rimetti riporta* togli* తిరిగి వెనక్కి* మళ్లీ మళ్ళీ वापस'),
  mute: matcher('mute silencia* silenzia* మ్యూట్* म्यूट*'),
  unmute: matcher('unmute* reactiva* riattiva* desilencia* అన్మ్యూట్* अनम्यूट*'),
  off: matcher('teesey* tiseyi* tisey* hatao hata nikalo తీసెయ్* తీసేయ్* हटाओ हटा निकालो'),
  week: matcher('week vaaram* varam* hafte hafta semana settimana వారం* వారానికి हफ्ते हफ्ता'),
  forever: matcher('always forever siempre sempre hamesha eppudu eppudoo eppatiki ఎప్పుడూ ఎప్పటికీ हमेशा'),
  how: matcher('how ela elaa kaise como come ఎలా कैसे'),
  /** Words that never name a person or place. */
  filler: matcher(`ai please the a an my me i for to of with in on this that it is
    naa na naaku naku nenu ee aa oka undi unnadi unnayi emi enti cheyyi cheyi chey cheyyandi cheyandi cheyava petti pettu kavali kaavali book order gurinchi tho lo loki ni nu tisukura teesukura tisuku teesuku ra choodu ivvu dayachesi
    నా నాకు నేను ఈ ఆ ఒక ఉంది ఉన్నాయి చేయి చెయ్యి చేయండి చెయ్యండి చేయవా పెట్టు కావాలి బుక్ ఆర్డర్ తో లో లోకి తీసుకురా తీసుకురండి దయచేసి ఇవ్వు చూడు కోసం
    mera meri mere mujhe main mein hai hain ek is us ye yeh wo woh ko ka ki ke kar karo karna kardo kijiye do dena chahiye lao laao se bhi kripya par pe liye baat ji
    मेरा मेरी मेरे मुझे मैं में है हैं एक इस उस ये यह वो वह को का की के कर करो करना करें कर दो कीजिए देना चाहिए लाओ लाना से भी कृपया पर बुक ऑर्डर लिए जी
    mi mis el la los las un una unos unas este esta esto ese esa está de del al a con por favor para en quiero quisiera necesito pide pideme pedir reserva puedes durante que lo es son y
    il lo gli le l i un uno una mia mio miei questo questa quella dell della del di da su per con voglio vorrei prenota prenotami ordina ordinami puoi è e d che sta favore`),
};

const marks: Record<BuiltInLanguage, (token: Token) => boolean> = {
  en: matcher('the my where is are find get to with and please what how i want an for this order can you'),
  te: matcher('naa naaku naku ekkada* cheyyi cheyi chey cheyyandi cheyandi kavali kaavali nunchi nundi vetuku* vethuku* chupinchu* choopinchu* ela undi ee tirigi tisukura teesukura petti pettu oka enti emi sinima* varaku'),
  hi: matcher('mera meri mere mujhe kahan kahaan kaha karo kardo kijiye chahiye hai hain ke liye kaise khana khaana wapas vapas dikhao hamesha se tak ko mein kya aur nahi dhoondo dhundo hafte jaana jana'),
  es: matcher('donde esta mi mis el la los un una quiero quisiera necesito pide pideme busca buscar por para favor entradas silencia pelicula comida como con al del desde hasta archiva desarchiva devuelve siempre semana puedes hola que cena muestrame abre'),
  it: matcher('dove dov il lo la mia mio un una voglio vorrei trova cerca per biglietti silenzia prenota ordina con come cibo cena del della al all dal archivia ripristina riporta sempre settimana puoi ciao che mostrami apri pranzo'),
};

/** The language a request is written in, or the app's language when a word like "pizza" doesn't tell. */
export function languageOf(text: string, appLanguage: Language): Language {
  if (/[\u0c00-\u0c7f]/.test(text)) return 'te';
  if (/[\u0900-\u097f]/.test(text)) return 'hi';
  const tokens = tokensOf(text);
  // Many languages share short words, so an added language gives way only to clear English.
  if (!isBuiltIn(appLanguage)) return tokens.filter(marks.en).length > tokens.length / 2 ? 'en' : appLanguage;
  const scores = (Object.keys(marks) as BuiltInLanguage[]).map((id) => ({ id, score: tokens.filter(marks[id]).length }));
  const best = Math.max(...scores.map((item) => item.score));
  if (!best) return appLanguage;
  const top = scores.filter((item) => item.score === best).map((item) => item.id);
  return top.find((id) => id === appLanguage) ?? top[0];
}

export function commandIn(text: string, appLanguage: Language): ChatCommand | undefined {
  const language = languageOf(text, appLanguage);
  // Claude reads requests in added languages.
  if (language === 'en' || !isBuiltIn(language)) return chatCommandIn(text);
  const tokens = tokensOf(text);
  const has = (key: keyof typeof is) => tokens.some(is[key]);
  const name = tokens
    .filter((token) => !(['chat', 'find', 'archive', 'unarchive', 'back', 'mute', 'unmute', 'off', 'week', 'forever', 'filler'] as const).some((key) => is[key](token)))
    .map((token) => token.raw).join(' ');
  if (has('how') && (has('mute') || has('unmute') || has('archive') || has('unarchive'))) return { action: 'help' };
  if (has('unmute') || (has('mute') && (has('off') || has('back')))) return { action: 'unmute', name };
  if (has('mute')) return { action: 'mute', name, length: has('forever') ? 'always' : has('week') ? 'a week' : '8 hours' };
  if (has('unarchive') || (has('back') && (has('chat') || has('archive'))) || (has('archive') && has('off'))) return { action: 'unarchive', name };
  if (has('find') && (has('chat') || has('archive'))) return { action: 'find', name };
  // "Archivados" on its own opens the list. "Archiva a Maya" archives.
  if (has('archive')) return tokens.length === 1 ? { action: 'find', name: '' } : { action: 'archive', name };
  return undefined;
}

export type Request = { kind: 'movies' } | { kind: 'events' } | { kind: 'ride'; trip: Trip } | { kind: 'food'; restaurantID?: string };

/** What a request in one of the other languages wants. English has its own rules. */
export function requestIn(text: string, language: Language): Request | undefined {
  const tokens = tokensOf(text);
  const has = (key: keyof typeof is) => tokens.some(is[key]);
  const food = (): Request => ({ kind: 'food', restaurantID: has('pizza') ? 'corner' : has('healthy') ? 'fieldhouse' : has('thai') ? 'lantern' : undefined });
  if (has('eats')) return food();
  if (has('ride')) return { kind: 'ride', trip: language === 'te' || language === 'hi' ? tripBefore(tokens) : tripAfter(tokens) };
  if (has('event')) return { kind: 'events' };
  if (has('movie')) return { kind: 'movies' };
  return has('food') || has('thai') || has('healthy') ? food() : undefined;
}

const join = (tokens: Token[]) => tokens.map((token) => token.raw.replace(/[\u200c\u200d]+$/, '')).join(' ');

/** Telugu and Hindi put the marker after the place: "office nunchi airport ki", "एयरपोर्ट तक". */
const fromAfter = matcher('nunchi nundi se నుంచి నుండి से');
const toAfter = matcher('ki ku varaku tak liye jaana jana jaane jane వరకు तक लिए जाना जाने');
function tripBefore(tokens: Token[]): Trip {
  const trip: Trip = { pickup: '', dropoff: '' };
  let place: Token[] = [];
  for (const token of tokens) {
    if (fromAfter(token)) { trip.pickup = join(place); place = []; }
    else if (toAfter(token)) { trip.dropoff ||= join(place); place = []; }
    else if (is.filler(token) || is.ride(token)) continue;
    else if (/(కి|కు)$/.test(token.raw) && token.raw.length > 3) {
      trip.dropoff ||= join([...place, { ...token, raw: token.raw.slice(0, -2) }]);
      place = [];
    } else place.push(token);
  }
  trip.dropoff ||= join(place);
  return trip;
}

/** Spanish and Italian put it before: "desde la oficina al aeropuerto", "da casa all'aeroporto". */
const fromBefore = matcher('desde da dal dalla dall dallo');
const toBefore = matcher('a al hasta para all alla allo per fino');
const article = matcher('el la los las il lo l gli le ir andare');
const ending = matcher('por favor porfa ahora adesso ora');
function tripAfter(tokens: Token[]): Trip {
  const places: Record<'pickup' | 'dropoff', Token[]> = { pickup: [], dropoff: [] };
  let part: 'pickup' | 'dropoff' | undefined;
  tokens.some((token, i) => {
    const isSpanishFrom = token.plain === 'de' && !part && tokens.slice(i + 2).some(toBefore);
    if (fromBefore(token) || isSpanishFrom) part = 'pickup';
    else if (toBefore(token)) {
      if (places.dropoff.length) return true;
      part = 'dropoff';
    } else if (part && (ending(token) || is.ride(token) || (token.plain === 'en' && tokens[i + 1] && is.ride(tokens[i + 1])))) {
      if (places[part].length) part = undefined;
    } else if (part && (places[part].length || !article(token))) places[part].push(token);
    return false;
  });
  return { pickup: join(places.pickup), dropoff: join(places.dropoff) };
}

/** Telugu and Hindi letters share one layout, so one table covers both. Similar sounds share a letter. */
const indicSounds = 'kkggncc' + 'jjnttddnttddnnppbbmyrrlllvsss';

/** A name's consonants, so "అలెక్స్" and "एलेक्स" match "Alex". */
function sounds(name: string): string {
  let result = '';
  if (/[\u0900-\u097f\u0c00-\u0c7f]/.test(name)) {
    const withoutEnding = name.replace(/[\u200c\u200d]/g, '').replace(/(తో|ని|ను|కి|కు|ది)$/, (end) => (name.length > 3 ? '' : end));
    for (const letter of withoutEnding) {
      const code = letter.charCodeAt(0);
      const place = code >= 0x0c00 ? code - 0x0c00 : code - 0x0900;
      if (place === 0x02) result += 'n';
      else if (place >= 0x15 && place <= 0x38) result += indicSounds[place - 0x15];
    }
  } else {
    result = fold(name).replace(/x/g, 'ks').replace(/ch/g, '1').replace(/ph|f/g, 'p').replace(/[cq]/g, 'k').replace(/1/g, 'c').replace(/z/g, 'j').replace(/w/g, 'v')
      .replace(/y(?![aeiou])/g, '').replace(/[^a-z]|[aeiouh]/g, '');
  }
  return result.replace(/(.)\1+/g, '$1');
}

export function isSameName(friendName: string, asked: string): boolean {
  if (` ${fold(friendName)} `.includes(` ${fold(asked)} `)) return true;
  if (!/[\u0900-\u097f\u0c00-\u0c7f]/.test(asked)) return false;
  const wanted = sounds(asked);
  return !!wanted && friendName.split(' ').some((part) => sounds(part) === wanted);
}
