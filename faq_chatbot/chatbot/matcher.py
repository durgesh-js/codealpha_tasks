"""Retrieval engine: finds the FAQ whose wording is closest to the user's question.

Pipeline:  text -> TF-IDF vector -> cosine similarity vs every stored phrasing
           -> best phrasing per FAQ -> rank -> decide answer / unsure / fallback
"""

import re
from dataclasses import dataclass

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .knowledge_base import FAQ, load_faqs

# Score thresholds (cosine similarity, 0..1). Tuned using tests/test_matcher.py.
ANSWER_THRESHOLD = 0.45   # at or above: confident answer
UNSURE_THRESHOLD = 0.25   # between the two: answer, but ask "did you mean?"
MAX_QUESTION_LENGTH = 500


# scikit-learn's stop-word list also contains action verbs that carry real meaning in
# career questions ("find an internship", "get a job", "make a resume"). Keep them.
KEEP_WORDS = {"find", "get", "give", "keep", "make", "move", "put", "see", "show", "take",
              "call", "back", "describe", "detail", "interest", "full", "name", "part",
              "system", "fill", "top", "side"}
STOP_WORDS = ENGLISH_STOP_WORDS - KEEP_WORDS

# Words that mean the same thing in this domain are mapped to one token.
# Extend this when the bot misses because users used a different word.
SYNONYMS = {
    "cv": "resume", "curriculum": "resume", "vitae": "resume",
    "internship": "intern", "trainee": "intern", "traineeship": "intern",
    "scared": "nervous", "afraid": "nervous", "anxious": "nervous", "anxiety": "nervous",
    "fear": "nervous", "nervousness": "nervous",
    "recruiter": "hr", "recruitment": "placement", "hiring": "placement",
    "salary": "stipend", "pay": "stipend",
}


def tokenize(text):
    """Lowercase -> split into words -> drop stop words -> strip plural 's' -> map synonyms.

    "Internships" and "internship" become the same token, so they match.
    """
    words = re.findall(r"[a-z0-9+#]+", text.lower())
    tokens = []
    for w in words:
        if w in STOP_WORDS:
            continue
        if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
            w = w[:-1]
        tokens.append(SYNONYMS.get(w, w))
    return tokens


@dataclass
class MatchResult:
    status: str            # "answer" | "unsure" | "fallback" | "invalid"
    score: float           # confidence of the best match, 0..1
    faq: FAQ = None        # best FAQ (None for fallback / invalid)
    suggestions: tuple = ()  # other likely questions to offer the user
    top_matches: tuple = ()  # [(question, score), ...] best FAQs, for "how I matched this"


class FAQMatcher:
    def __init__(self, faqs=None):
        self.faqs = faqs if faqs is not None else load_faqs()

        # Flatten: one row per phrasing, remembering which FAQ it belongs to.
        self._phrasings, self._owner = [], []
        for idx, faq in enumerate(self.faqs):
            for question in faq.questions:
                self._phrasings.append(question)
                self._owner.append(idx)

        # tokenizer=tokenize: our own cleaning (stop words + plurals), see above.
        # ngram_range=(1, 2): single words AND word pairs ("job offer").
        # sublinear_tf: a word repeated 10x doesn't count 10x.
        self._vectorizer = TfidfVectorizer(
            tokenizer=tokenize, token_pattern=None, lowercase=False,
            ngram_range=(1, 2), sublinear_tf=True,
        )
        self._matrix = self._vectorizer.fit_transform(self._phrasings)

    def _scores_per_faq(self, text):
        """Return a list of the best similarity score for each FAQ."""
        query_vec = self._vectorizer.transform([text])
        sims = cosine_similarity(query_vec, self._matrix).ravel()
        # Coverage penalty: unknown words are invisible to TF-IDF, so a query like
        # "land internship" would look identical to "internship". Shrink the score
        # in proportion to how many of the user's words we did not recognise.
        sims = sims * self._coverage(text) ** 0.5
        best = [0.0] * len(self.faqs)
        for sim, owner in zip(sims, self._owner):
            if sim > best[owner]:
                best[owner] = float(sim)
        return best

    def _coverage(self, text):
        """Fraction (0..1) of the question's meaningful words found in our vocabulary."""
        tokens = tokenize(text)
        if not tokens:
            return 0.0
        known = sum(1 for t in tokens if t in self._vectorizer.vocabulary_)
        return known / len(tokens)

    def ask(self, text, n_suggestions=3):
        text = (text or "").strip()
        if not text or len(text) > MAX_QUESTION_LENGTH:
            return MatchResult(status="invalid", score=0.0,
                               suggestions=self.suggested_questions(n_suggestions))

        scores = self._scores_per_faq(text)
        ranked = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)
        top = ranked[0]
        top_score = scores[top]

        # Related questions: next-best FAQs that scored above zero.
        related = tuple(self.faqs[i].questions[0] for i in ranked[1:] if scores[i] > 0)[:n_suggestions]

        top_matches = tuple((self.faqs[i].questions[0], round(scores[i], 2))
                            for i in ranked[:3] if scores[i] > 0)

        if top_score >= ANSWER_THRESHOLD:
            return MatchResult("answer", top_score, self.faqs[top], related, top_matches)
        if top_score >= UNSURE_THRESHOLD:
            return MatchResult("unsure", top_score, self.faqs[top], related, top_matches)
        return MatchResult("fallback", top_score, None,
                           self.suggested_questions(n_suggestions), top_matches)

    def topics(self):
        """{category: [first phrasing of each FAQ]}, in file order. Used by the sidebar."""
        out = {}
        for faq in self.faqs:
            out.setdefault(faq.category, []).append(faq.questions[0])
        return out

    def suggested_questions(self, n=3):
        """Starter questions: the first phrasing of the first FAQ in each category."""
        seen, out = set(), []
        for faq in self.faqs:
            if faq.category not in seen:
                seen.add(faq.category)
                out.append(faq.questions[0])
        return tuple(out[:n]) if n else tuple(out)
