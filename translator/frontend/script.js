// Controller: connects the controls, the Flask backend and the animated stage.

const API_URL = "http://127.0.0.1:5000/translate";
const TIMEOUT_MS = 45000;

// 1. Elements
const $ = (id) => document.getElementById(id);
const sourceLanguage = $("source-language");
const targetLanguage = $("target-language");
const inputText = $("input-text");
const outputText = $("output-text");
const translateButton = $("translate-button");
const clearButton = $("clear-button");
const copyButton = $("copy-button");
const swapButton = $("swap-button");
const statusMessage = $("status-message");
const spokenTranslation = $("spoken-translation");

const stage = new Stage($("stage"), $("ink"), $("seam"));

// The request in progress, or null. Holding it in one place is what makes repeated
// clicks, Clear and language changes safe: anything that is not "current" is ignored.
let current = null;
let flights = 0;             // number of the newest landing; older ones must not touch the page
let hasFlown = false;        // the first landing is slower than the ones after it


// 2. Small helpers
function say(message) {
    statusMessage.textContent = message;
}

// Largest size at which the text fits its area. Below the smallest size it scrolls.
const SIZES = [56, 50, 44, 38, 33, 29, 25, 22, 19];
function fit(field) {
    const phone = innerWidth < 600;
    const scale = { ta: 0.84, ar: 1.18, ja: 0.9 }[field.lang] || 1;
    // Measuring thousands of characters on every key press is slow, and they never fit large.
    for (const size of field.value.length > 1500 ? SIZES.slice(-1) : SIZES) {
        if (phone && size > 29) continue;
        if (size > 44 && (innerWidth < 1200 || innerHeight < 760)) continue;
        field.style.setProperty("--size", Math.max(17, size * scale) + "px");
        if (field.scrollHeight <= field.clientHeight + 1) break;
    }
    field.classList.toggle("scrolls", field.scrollHeight > field.clientHeight + 1);
}

function dress(field, name, placeholder) {
    const language = LANGUAGES[name];
    field.lang = language.code;
    field.dir = language.dir;
    field.placeholder = language[placeholder];
    field.previousElementSibling.classList.toggle("rtl", language.dir === "rtl");
    fit(field);
}

function dressBoth() {
    dress(inputText, sourceLanguage.value, "write");
    dress(outputText, targetLanguage.value, "wait");
}

// Fonts download when first needed. Wait for them (briefly) so the letters do not land
// on the shapes of a fallback font.
function fontsFor(field) {
    const { fontFamily } = getComputedStyle(field);
    const loading = document.fonts.load(`32px ${fontFamily}`, field.value).catch(() => {});
    return Promise.race([loading, new Promise((done) => setTimeout(done, 1500))]);
}

function setBusy(busy) {
    // aria-disabled instead of disabled: a disabled button would lose keyboard focus.
    if (!busy) inputText.classList.remove("departed");
    translateButton.setAttribute("aria-disabled", String(busy));
    translateButton.textContent = busy ? "Translating" : "Translate";
    $("target-pane").setAttribute("aria-busy", String(busy));
}

function showOutput(text) {
    outputText.value = text;
    outputText.scrollTop = 0;
    outputText.classList.remove("arriving");
    fit(outputText);
}

// Stop whatever is happening: the request, the flight and the busy state.
function stopCurrent() {
    if (current) current.abort.abort();
    current = null;
    setBusy(false);
    flights++;                                  // an unfinished landing no longer counts
    outputText.classList.remove("arriving");
    stage.cancel();
}


// 3. Language menus, built from LANGUAGES
function fillMenu(select, chosen) {
    for (const [name, language] of Object.entries(LANGUAGES)) {
        const option = document.createElement("option");
        option.value = name;
        option.style.setProperty("--pigment", language.ink);
        const own = document.createElement("span");
        own.className = "own";
        own.lang = language.code;
        own.textContent = language.own;
        option.append(own);
        if (language.own !== name) {
            const english = document.createElement("span");
            english.className = "english";
            english.textContent = name;
            option.append(" ", english);
        }
        option.selected = name === chosen;
        select.append(option);
    }
}

const chosen = { source: "English", target: "Tamil" };

function languageChanged(side) {
    const select = side === "source" ? sourceLanguage : targetLanguage;
    const other = side === "source" ? targetLanguage : sourceLanguage;
    const otherSide = side === "source" ? "target" : "source";
    const previous = chosen[side];

    // Choosing the language already on the other side means "the other way round".
    if (select.value === other.value) {
        select.value = previous;
        return swapLanguages();
    }

    const interrupted = current !== null;
    if (interrupted || outputText.classList.contains("arriving")) stopCurrent();
    chosen[side] = select.value;
    if (interrupted || (side === "target" && outputText.value)) {
        showOutput("");
        say(inputText.value.trim() ? `Press Translate for ${targetLanguage.value}.` : "");
    } else {
        say("");
    }
    dressBoth();        // first, because Arabic moves the menu and the ink starts there
    stage.setInk(side === "source" ? 0 : 1, LANGUAGES[select.value].ink, select);
}


// 4. Translate
async function translate() {
    if (current) return;
    const text = inputText.value.trim();

    if (!text) {
        say("Please enter some text.");
        inputText.focus();
        return;
    }
    if (sourceLanguage.value === targetLanguage.value) {
        say("Choose two different languages.");
        return;
    }

    const job = current = { abort: new AbortController() };
    const target = targetLanguage.value;
    const timer = setTimeout(() => job.abort.abort("timeout"), TIMEOUT_MS);
    setBusy(true);
    say("Please wait...");
    showOutput("");
    spokenTranslation.textContent = "";
    stage.depart(inputText);
    // The letters have left, so what stays behind is only their trace.
    inputText.classList.toggle("departed", !stage.still && stage.letters.active);

    try {
        const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                text: text,
                source_language: sourceLanguage.value,
                target_language: target
            }),
            signal: job.abort.signal
        });
        // An error page may not be JSON, so a parse failure must not hide the real problem.
        const data = (await response.json().catch(() => null)) || {};
        if (!response.ok) throw new Error(data.error || `Translation failed (error ${response.status}).`);
        if (!data.translated_text) throw new Error("The server sent an empty translation.");
        if (current !== job) return;

        // The real text is in the page at once, so Copy and screen readers never wait
        // for the animation. Only its colour is held back while the letters land.
        outputText.value = data.translated_text;
        outputText.scrollTop = 0;
        fit(outputText);
        spokenTranslation.lang = LANGUAGES[target].code;
        spokenTranslation.textContent = data.translated_text;
        say(`Translated into ${target}.`);
        current = null;
        setBusy(false);

        const flight = ++flights;
        if (!stage.still) outputText.classList.add("arriving");
        try {
            await fontsFor(outputText);
            if (flight !== flights || current) return;
            fit(outputText);
            await stage.arrive(outputText, !hasFlown);
            hasFlown = true;
        } finally {
            // Whatever happens to the animation, the translation must end up visible.
            if (flight === flights && !current) {
                outputText.classList.remove("arriving");
                stage.cancel();
            }
        }
    } catch (error) {
        if (current !== job) return;            // cancelled by the user
        const timedOut = job.abort.signal.reason === "timeout";
        const unreachable = error instanceof TypeError;
        stopCurrent();
        say(timedOut ? "The translator took too long. Please try again."
            : unreachable ? "Can't reach the translator. Check that the Flask server is running."
            : error.message);
        console.warn("Translation error:", error);
    } finally {
        clearTimeout(timer);
    }
}


// 5. Swap
// The two sides trade places on the page. The values are already exchanged when this
// runs, so each element starts where its content was and travels home. The timing and
// the curve match the turning seam, which makes it one movement instead of two.
function crossOver(pane, otherPane, bow) {
    if (stage.still) return;
    const here = pane.getBoundingClientRect(), there = otherPane.getBoundingClientRect();
    const x = there.left - here.left, y = there.top - here.top;
    const stacked = stage.stacked.matches;
    const bend = stacked ? `${x / 2 + bow * 40}px, ${y / 2}px` : `${x / 2}px, ${y / 2 + bow * 90}px`;
    for (const part of pane.querySelectorAll(".language, textarea")) {
        part.animate(
            [
                { transform: `translate(${x}px, ${y}px)`, opacity: 1, easing: "cubic-bezier(.7, 0, .84, .5)" },
                { transform: `translate(${bend})`, opacity: 0.05, easing: "cubic-bezier(.16, .5, .3, 1)" },
                { transform: "none", opacity: 1 }
            ],
            { duration: 1300 }
        );
    }
}

function swapLanguages() {
    stopCurrent();
    [chosen.source, chosen.target] = [targetLanguage.value, sourceLanguage.value];
    sourceLanguage.value = chosen.source;
    targetLanguage.value = chosen.target;

    const previousText = inputText.value;
    inputText.value = outputText.value;
    outputText.value = previousText;
    dressBoth();
    say("");

    stage.swap(LANGUAGES[chosen.source].ink, LANGUAGES[chosen.target].ink);
    swapButton.style.setProperty("--turn", stage.turns * 180 + "deg");
    crossOver($("source-pane"), $("target-pane"), -1);
    crossOver($("target-pane"), $("source-pane"), 1);
}


// 6. Clear and copy
function clearAll() {
    stopCurrent();
    inputText.value = "";
    showOutput("");
    spokenTranslation.textContent = "";
    fit(inputText);
    say("");
    inputText.focus();
}

async function copyTranslation() {
    if (!outputText.value) return say("Nothing to copy.");
    try {
        await navigator.clipboard.writeText(outputText.value);
        say("Translation copied!");
    } catch (error) {
        // Older or stricter browsers: select the text so Ctrl + C works.
        outputText.focus();
        outputText.select();
        say("Could not copy. The text is selected, so press Ctrl + C.");
    }
}


// 7. Wire everything up
fillMenu(sourceLanguage, chosen.source);
fillMenu(targetLanguage, chosen.target);
stage.setInk(0, LANGUAGES[chosen.source].ink);
stage.setInk(1, LANGUAGES[chosen.target].ink);
dressBoth();

sourceLanguage.addEventListener("change", () => languageChanged("source"));
targetLanguage.addEventListener("change", () => languageChanged("target"));
translateButton.addEventListener("click", translate);
swapButton.addEventListener("click", swapLanguages);
clearButton.addEventListener("click", clearAll);
copyButton.addEventListener("click", copyTranslation);
inputText.addEventListener("input", () => fit(inputText));

document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        translate();
    } else if (outputText.classList.contains("arriving") && !["Control", "Meta", "Shift", "Alt"].includes(event.key)) {
        // Any key skips the rest of the landing.
        flights++;
        outputText.classList.remove("arriving");
        stage.cancel();
    }
});

const refit = () => { fit(inputText); fit(outputText); };
new ResizeObserver(refit).observe(outputText);
document.fonts.ready.then(refit);
if (matchMedia("(hover: hover)").matches) inputText.focus({ preventScroll: true });
