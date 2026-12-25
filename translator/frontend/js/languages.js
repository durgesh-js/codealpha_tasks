// The single source of truth for languages.
// To add one: add an entry here. The menus, colours, fonts and direction follow.
//   key          the English name. The backend receives exactly this string.
//   own          the language's name in its own script
//   ink          background pigment. Keep it dark: paper text (#FBF4E6) sits on it.
//   write/wait   placeholders for the two text areas
const LANGUAGES = {
    English:  { code: "en", dir: "ltr", own: "English",  ink: "#213E96", write: "Write something",       wait: "Translation" },
    Tamil:    { code: "ta", dir: "ltr", own: "தமிழ்",      ink: "#A12A1B", write: "இங்கே எழுதுங்கள்",          wait: "மொழிபெயர்ப்பு" },
    French:   { code: "fr", dir: "ltr", own: "Français", ink: "#5C2A78", write: "Écrivez ici",           wait: "Traduction" },
    Spanish:  { code: "es", dir: "ltr", own: "Español",  ink: "#8A4B08", write: "Escribe aquí",          wait: "Traducción" },
    German:   { code: "de", dir: "ltr", own: "Deutsch",  ink: "#47520F", write: "Hier schreiben",        wait: "Übersetzung" },
    Japanese: { code: "ja", dir: "ltr", own: "日本語",    ink: "#981E68", write: "ここに入力",              wait: "翻訳" },
    Arabic:   { code: "ar", dir: "rtl", own: "العربية",   ink: "#0A6155", write: "اكتب هنا",               wait: "الترجمة" }
};
