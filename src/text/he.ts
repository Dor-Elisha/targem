import { languageName as englishName } from "@/engine/render";
import type { StopReason, VideoRef } from "@/engine/types";
import { isMovie, videoName, type Video } from "@/engine/video";
import type { FailureCode } from "@/lib/failure";
import type { Agent } from "@/lib/stage";
import type { AgentWords, Text } from "./en";
import { isolate } from "./isolate";

// Buttons are in the imperative. Everything else addresses nobody as a man or a woman.

const kindOf = (target: VideoRef): string => (isMovie(target) ? "הסרט" : "הפרק");
const countEpisodes = (count: number): string => (count === 1 ? "פרק אחד" : `${count} פרקים`);

const languages = new Intl.DisplayNames("he", { type: "language", fallback: "none" });
/** Codes that only the subtitle library uses. */
const LIBRARY_LANGUAGES: Record<string, string> = {
  pob: "פורטוגזית ברזילאית",
  zht: "סינית מסורתית",
  zhe: "סינית",
  zhc: "סינית",
};

function hebrewName(language: string): string | undefined {
  try {
    return LIBRARY_LANGUAGES[language] ?? languages.of(language);
  } catch {
    // The library also holds codes that are not in any standard, and empty ones.
    return undefined;
  }
}

/** A language after a one-letter preposition, which is written as part of a Hebrew word and apart from an English one. */
function withPreposition(letter: string, language: string): string {
  const name = hebrewName(language);
  return name ? `${letter}${name}` : `${letter}־${isolate(englishName(language))}`;
}

function agent(agent: Agent, target: VideoRef): AgentWords {
  switch (agent) {
    case "locate":
      return {
        name: "איתור",
        next: "מוצא את הכתוביות המתאימות",
        working: "מחפש את הכתוביות המתאימות",
        done: "הכתוביות המתאימות נמצאו",
      };
    case "analyze": {
      const whole = `כל ${kindOf(target)}`;
      return { name: "ניתוח", next: `קורא את ${whole}`, working: `קורא עכשיו את ${whole}`, done: `${whole} נקרא` };
    }
    case "translate":
      return { name: "תרגום", next: "כותב את העברית", working: "כותב עכשיו את העברית", done: "העברית נכתבה" };
    case "review":
      return { name: "ביקורת", next: "בודק כל שורה", working: "בודק עכשיו כל שורה", done: "כל השורות נבדקו" };
  }
}

const stops: Record<StopReason, string> = {
  no_match: "לא נמצאו כתוביות שמתאימות בוודאות.",
  no_subtitles: "לא נמצאו כתוביות שאפשר לתרגם מהן.",
  no_english: "לא נמצאו כתוביות שאפשר לתרגם מהן.",
  already_uploaded: "הכתוביות האלה כבר תורגמו ונמצאות כאן.",
  budget: "התרגום דרש יותר עבודה ממה שמותר בפעם אחת.",
  refused: "מודל ה־AI סירב להמשיך בתרגום הזה.",
  bad_model_output: "אחד השלבים לא החזיר תשובה שאפשר להשתמש בה.",
  file_errors: "הייתה בעיה בקובץ הכתוביות.",
  account: "יש בעיה במפתח או בחשבון של שירות ה־AI.",
  provider_error: "אחד השירותים לא הגיב כמו שצריך.",
};

const failures: Record<FailureCode, string> = {
  no_connection: "האתר לא מגיב. אפשר לנסות שוב בעוד רגע",
  download_failed: "לא הצלחנו להוריד את הכתוביות. אפשר לנסות שוב בעוד דקה",
  other_active: "תרגום אחר עדיין רץ",
  series_busy: "הסדרה הזאת בתרגום כרגע. אפשר לנסות שוב בעוד כמה דקות",
  no_episodes_left: "כל הפרקים שלך נוצלו",
  daily_limit: "היו היום הרבה תרגומים. אפשר לנסות שוב מחר",
  over_limit: "התרגום הזה דורש יותר עבודה ממה שמותר בפעם אחת",
  cannot_resume: "אי אפשר להמשיך את התרגום הזה",
  movies_local_only: "סרטים אפשר לתרגם רק במחשב האישי",
  demo_only: "רק הפרק שבדמו זמין כאן",
  invite_ended: "ההזמנה שלך כבר לא פעילה",
  link_ended: "הקישור הזה כבר לא פעיל",
  log_in_again: "צריך להיכנס מחדש",
  wrong_password: "הסיסמה שגויה",
  too_many_attempts: "היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד 15 דקות",
  invalid: "חסר פרט או שפרט אחד שגוי",
  settings: "חסרה הגדרה במחשב שמריץ את Targem. הפירוט ביומן השרת",
  unknown: "משהו השתבש. אפשר לנסות שוב",
};

const movieName = ({ title, target }: Video) => isolate(videoName({ title, target }));

export const he: Text = {
  description: "תרגום כתוביות של פרקים לעברית.",
  name: isolate,
  video: ({ title, target }) =>
    isMovie(target) ? movieName({ title, target }) : `${isolate(title)}, עונה ${target.season}, פרק ${target.episode}`,
  videoShort: (video) => isolate(videoName(video)),
  episodeInSeries: (season, episode) => `עונה ${season}, פרק ${episode}`,
  language: "שפה",
  tryAgain: "נסה שוב",
  translateToHebrew: "תרגם לעברית",
  downloadSubtitles: "הורד כתוביות",
  alreadyTranslated: "כבר תורגם",
  requestAccess: "בקש גישה",
  othersNeedAccess: "לתרגום פרקים אחרים צריך גישה.",
  openActiveRun: "עבור לתרגום הפעיל",
  downloadFailed: failures.download_failed,
  // A page that stayed open may hear of a code that it does not know yet.
  failure: ({ code }) => (failures as Partial<Record<string, string>>)[code] ?? failures.unknown,
  copy: { button: "העתק", copied: "הועתק", failed: "ההעתקה לא הצליחה. אפשר לסמן את הטקסט ולהעתיק ידנית." },
  notFound: { title: "הדף הזה לא קיים", back: "עבור לדף הראשי" },

  home: {
    title: "איזה פרק לתרגם לעברית?",
    titleWithMovies: "מה לתרגם לעברית?",
    manageAccess: "נהל גישה",
    episodesLeft: (left, all) => (left === 1 ? `נשאר פרק אחד מתוך ${all}` : `נשארו ${left} מתוך ${countEpisodes(all)}`),
    noneLeft: "כל הפרקים שלך נוצלו",
    noneLeftReason: "הכתוביות נשארות כאן, ועדיין אפשר להוריד אותן.",
    inviteEnded: "ההזמנה שלך כבר לא פעילה",
    inviteEndedReason: "האתר חזר למצב דמו.",
    askOwner: (owner) => `לקבלת גישה אפשר לפנות אל ${isolate(owner)} בכתובת`,
    translatingWith: (model) => `התרגום נעשה עם ${isolate(model)}.`,
    demoTitle: "איך זה עובד",
    playDemo: "הפעל את הדמו",
    yourTranslations: "התרגומים שלך",
    statuses: { running: "בתרגום", interrupted: "נעצר", stopped: "נעצר", uploaded: "מוכן" },
  },

  search: {
    series: { label: "סדרה", placeholder: "שם הסדרה באנגלית", nothing: "לא נמצאה סדרה. החיפוש עובד עם שמות באנגלית." },
    both: {
      label: "סדרה או סרט",
      placeholder: "שם הסדרה או הסרט באנגלית",
      nothing: "לא נמצאו סדרה או סרט. החיפוש עובד עם שמות באנגלית.",
    },
    kinds: { series: "סדרה", movie: "סרט" },
    searching: "מתבצע חיפוש…",
    failed: "החיפוש לא מגיב. אפשר לנסות שוב בעוד רגע.",
  },

  choose: {
    anotherSeries: "בחר סדרה אחרת",
    somethingElse: "בחר משהו אחר",
    loadingSeasons: "העונות נטענות…",
    seasonsFailed: "לא הצלחנו לטעון את העונות.",
    noEpisodes: "עוד לא שודרו פרקים.",
    season: "עונה",
    seasonNumber: (season) => `עונה ${season}`,
    episode: "פרק",
    blocks: { finished: "כבר תורגם", demo: "לא בדמו" },
    notChecked: "לא הצלחנו לבדוק אילו פרקים כבר תורגמו.",
    movie: "סרט",
    checkingMovie: "בדיקה אילו כתוביות קיימות…",
    movieFailed: "לא הצלחנו לבדוק את הכתוביות.",
    movieNotes: {
      ready: [],
      hebrew: ["כבר יש כתוביות בעברית לסרט הזה.", "אפשר בכל זאת לתרגם אותו עם Targem."],
      only_hebrew: ["כבר יש כתוביות בעברית לסרט הזה.", "אין כתוביות בשפה אחרת שאפשר לתרגם מהן."],
      no_subtitles: ["עוד אין לסרט הזה כתוביות שאפשר לתרגם מהן."],
      finished: ["הסרט הזה כבר תורגם."],
      unknown: ["לא הצלחנו לבדוק אילו כתוביות קיימות.", "אפשר בכל זאת לנסות לתרגם."],
    },
  },

  run: {
    notFound: "התרגום לא נמצא",
    title: (target) => `${kindOf(target)} שלך בתרגום`,
    saving: "הכתוביות שלך נשמרות",
    scenes: (done, total) => `${done} מתוך ${total} סצנות מוכנות`,
    moviePatience: ["תרגום סרט לוקח יותר זמן מתרגום פרק.", "צריך להשאיר את Targem פתוח עד הסוף."],
    isRecording: "זו הקלטה של תרגום אמיתי, במהירות גבוהה יותר.",
    agents: "הסוכנים",
    agent,
    states: { next: "הבא", working: "בעבודה", done: "הסתיים" },
  },

  ready: {
    title: "הכתוביות שלך מוכנות",
    allLines: (count) => `כל ${count} השורות בעברית.`,
    unconfirmed: (target) => `כדאי לבדוק את השורות הראשונות, כי לא נמצא אישור שהן שייכות ל${isMovie(target) ? "סרט" : "פרק"} הזה.`,
    movieVersion: (file) => `התזמון מתאים לגרסה הזאת של הסרט: ${isolate(file)}`,
    another: (target) => (isMovie(target) ? "תרגם משהו נוסף" : "תרגם פרק נוסף"),
    subtitles: "כתוביות",
    addToStremio: "הוסף ל־Stremio",
    addonNote: (owner) =>
      `הן נמצאות גם בתוסף של ${isolate(owner)} ל־Stremio. מוסיפים אותו פעם אחת, וכל פרק שתורגם מופיע שם לבד.`,
    addonHelp: "Stremio לא נפתח?",
    addonHelpText: "צריך להעתיק את הכתובת ולהדביק אותה בשדה החיפוש שבדף התוספים (Addons) ב־Stremio.",
    addonAddress: "כתובת התוסף",
    translatedLines: "שורות מתורגמות",
    demoLines: "אלה שורות אמיתיות מהתרגום.",
    playAgain: "הפעל שוב את הדמו",
    translateEpisode: "תרגם פרק",
  },

  stopped: {
    title: "התרגום נעצר",
    message: ({ reason }) => stops[reason],
    cutOff: (name, target) => `התרגום נקטע בשלב "${agent(name, target).name}".`,
    cutOffSaving: "התרגום נקטע בזמן שמירת הכתוביות.",
    kept: "השלבים שהסתיימו נשמרו, וההמשך יתחיל משם.",
    resume: "המשך",
    another: (target) => (isMovie(target) ? "בחר משהו אחר" : "בחר פרק אחר"),
  },

  invite: {
    tab: "הזמנה",
    title: (owner, episodes) => `הזמנה מ־${isolate(owner)} לתרגם ${countEpisodes(episodes)}`,
    text: "אפשר לבחור פרק מכל סדרה ולקבל כתוביות בעברית, כקובץ או ב־Stremio. הדפדפן הזה יזכור את ההזמנה.",
    start: "התחל",
    ended: "הקישור הזה כבר לא פעיל",
    askForNew: (owner) => `לקבלת קישור חדש אפשר לפנות אל ${isolate(owner)} בכתובת`,
  },

  admin: {
    title: "גישה",
    note: "יצירת קישור למי שיוכל לתרגם פרקים אמיתיים.",
    name: "שם",
    episodes: "פרקים",
    createLink: "צור קישור",
    newLink: "קישור חדש",
    linkFor: (name) => `קישור עבור ${isolate(name)}`,
    linkNote: "צריך להעתיק אותו עכשיו. הוא לא יוצג שוב, וכל מי שמחזיק בו יכול להשתמש בפרקים האלה.",
    whoHasAccess: "למי יש גישה",
    nobody: "עוד אין למישהו גישה.",
    used: (used, all) => (used === 1 ? `נוצל פרק אחד מתוך ${all}` : `נוצלו ${used} מתוך ${countEpisodes(all)}`),
    revoke: "בטל גישה",
    revokeName: (name) => `בטל את הגישה של ${isolate(name)}`,
    confirmRevoke: (name) => `לבטל את הגישה של ${isolate(name)}? הקישור יפסיק לעבוד.`,
    password: "סיסמה",
    logIn: "היכנס",
  },

  key: {
    title: "כדי לתרגם צריך להוסיף מפתח API",
    note: "עושים את זה פעם אחת, וזה לוקח כמה דקות.",
    get: "קבלת מפתח",
    getText: "מפתח API הוא קוד סודי שמאפשר ל־Targem להשתמש במודל AI. נכנסים לאחד מהאתרים האלה ויוצרים מפתח:",
    getNote: "מנוי ל־ChatGPT, ל־Claude או ל־Gemini הוא לא מפתח.",
    give: "הוספת המפתח ל־Targem",
    giveText: "פותחים את Terminal (ב־Windows: Command Prompt), מדביקים את השורה הזאת ולוחצים Enter:",
    line: "שורה להדבקה",
    giveNote: "נפתח קובץ טקסט. מדביקים את המפתח מיד אחרי סימן ה־= של החברה שלו, ושומרים את הקובץ.",
    refresh: "רענון הדף",
    refreshText: "השלבים האלה נעלמים ואפשר לתרגם. אם הם עדיין כאן, סוגרים את Targem ומפעילים אותו מחדש.",
  },

  details: {
    title: "פרטים טכניים",
    close: "סגור",
    demo: "הקלטה של תרגום אמיתי, שמוצגת בכ־40 שניות במקום 4 דקות. הזמנים בתוך השלבים הם הזמנים האמיתיים.",
    stepList: "שלבים",
    steps: { locate: "איתור", analyze: "ניתוח", translate: "תרגום", review: "ביקורת", check: "בדיקה", publish: "שמירה" },
    stepStatuses: { waiting: "ממתין", working: "בעבודה", done: "הסתיים", stopped: "נעצר" },
    originalMessage: "ההודעה המקורית",
    corrections: "תיקונים",
    line: (cue) => `שורה ${cue}`,
    before: "לפני",
    after: "אחרי",
    uncertain: "שורות לא ודאיות",
    glossaryNew: "חדש במילון המונחים",
    glossaryConflicts: "סתירות מול מילון המונחים",
    warnings: "אזהרות",
    goodToKnow: "כדאי לדעת",
    confirmed: (target) => `הכתוביות הותאמו ל${isMovie(target) ? "סרט" : "פרק"}.`,
    unconfirmed: (target) =>
      `שום דבר בכתוביות לא אישר שהן שייכות ל${isMovie(target) ? "סרט" : "פרק"} הזה, ולכן כדאי לבדוק את השורות הראשונות.`,
    missing: (missing) =>
      `לא היו כתוביות ${missing.map((language) => withPreposition("ב", language)).join(" או ")}, ולכן יש פחות ודאות לגבי זכר ונקבה ולגבי המשמעות.`,
    otherSource: (language) => `לא היו כתוביות מתאימות באנגלית, ולכן התרגום נעשה ${withPreposition("מ", language)}.`,
    timing: (language) => `התזמון נלקח מהקובץ ${withPreposition("ב", language)} ולא נבדק מול הווידאו שלך.`,
  },
};
