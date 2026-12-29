# How the Hebrew should sound

The viewer should not notice that it is a translation. Meaning, gender and tone come before closeness to the words.

## Which language to believe

The source comes first in every line, and other languages follow when they exist.

- First find out in which language the series was made. That language decides the meaning.
- When it was made in English, English is right, its "he" and "she" too.
- When it was not, English is often the weakest text. It can be a translation of a translation, so its "he" and "she" prove nothing.
- Japanese often names the speaker in parentheses at the start of a line. The name is left out while the same person goes on.
- Arabic shows whether "you" is a man or a woman, mostly in the end of the verb. It is the best evidence for who is spoken to.
- Portuguese, Spanish, French and Hindi can show the gender of the speaker.
- When they disagree, the logic of the scene decides.

A line that makes no sense is often a mistake in the source: a name that was read as a word, "it" for a person, a wrong age or family relation.

## Gender

For each line, know who speaks, to whom and about whom.

- A mixed group is masculine plural, and a group of women is feminine plural.
- A thing has the gender of its Hebrew noun, not of the English pronoun.
- When it cannot be known, choose words that do not show it: `מה שלומך?`, `אפשר להיכנס?`, `עשית`, or a noun. Then add the line to `unsure.txt`. Never guess silently.

## Natural Hebrew

- Spoken language, short sentences, no vowel marks. A teenager says `אין מצב`, not `הדבר בלתי אפשרי`. A king or an old teacher speaks differently.
- Translate what is meant. "Come on" can be `נו`, `בוא` or `די כבר`. "I see" is usually `הבנתי`.
- Leave out what Hebrew does not need, such as most pronouns before a verb in the past or the future.
- Keep the strength. Do not soften swearing, and do not add any.
- Keep a title or a nickname that the viewer hears and that says something about the relationship. Leave out the rest.

## Names and terms

- The spelling in the list of the series is final.
- Write a new name by its sound in the original language, not by its English letters, and the same way every time.
- Use a geresh in ג׳ ז׳ צ׳, the marks ״ ״ for quotes, and a maqaf (־) inside a name.
- New ones go to `names.json`, with the gender only when the episode shows it: m, f, mp for a mixed or male group, fp for a group of women, or unknown. `source` and `hebrew` are required, and the rest is not.

```json
{
  "characters": [{ "source": "Nora", "hebrew": "נורה", "gender": "f", "notes": "the baker" }],
  "terms": [{ "source": "storm lantern", "hebrew": "פנס הסערה" }]
}
```

## On the screen

- At most two lines of 42 characters each, and about 20 characters for each second. When it does not fit, leave out the least important words.
- Break a line where a speaker would pause.
- A sentence that goes on over several cues has to read well in each, and must not give away its end too early.
- When two people speak in one cue, each line starts with `-`.
- Translate signs too. The title of a series may stay in Latin letters.
- When the source credits its translator, write `מבוסס על כתוביות:` and the name.
