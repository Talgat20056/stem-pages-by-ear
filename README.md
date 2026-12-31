# stem-pages-by-ear

An agent skill that turns STEM course pages (equations, multi-level tables, diagrams) into HTML a screen reader can follow, and then checks how the maths is actually spoken.

Works with agents that load `SKILL.md` folders. Written and tried in Claude Code; not tried in Codex or ChatGPT.

## What it adds

General PDF and Office accessibility skills already exist, for example [pdf-accessibility-fixer](https://github.com/naimbh/pdf-accessibility-fixer) and [accessible-document-skill](https://github.com/tibbsa/accessible-document-skill). This one is only about the parts that are hard in STEM:

- a script that prints every equation as two speech rule sets say it, and flags known misreadings
- row and column headers for tables with two header levels
- figure descriptions that do not give away exam answers
- a list of questions for the author instead of silent guesses

## Install (Claude Code)

```
git clone <this repository> ~/.claude/skills/stem-pages-by-ear
cd ~/.claude/skills/stem-pages-by-ear/scripts && npm install
```

Then ask: "Make these lecture notes readable with a screen reader."

## Use the checker alone

```
node scripts/check.mjs page.html --source original.txt --out report.md
```

Needs Node 22.22 or later. Run the tests with `cd scripts && npm test`.

## Limits

- Not yet tried by a blind reader or with a real screen reader. Speech comes from Speech Rule Engine; NVDA, JAWS and VoiceOver may word maths differently.
- The checker cannot tell whether an equation matches the original. A person who knows the subject has to compare them.
- English speech only.
- It does not make a page legally compliant with the ADA, WCAG or PDF/UA.

## Licences

Code and instructions: MIT. `examples/three-samples.html` contains adapted course material under CC BY 4.0 and CC BY-SA 3.0; the credits are at the bottom of that page.
