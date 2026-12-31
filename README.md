# stem-pages-by-ear

An agent skill that turns STEM course pages (equations, multi-level tables, diagrams) into HTML a screen reader can follow, and then checks how the maths is actually spoken.

![How it works in four steps: sort the files, convert them to a web page, listen to how every equation is spoken, and hand over the page with questions for the teacher.](docs/how-it-works.svg)

![Before and after. Plain conversion says "the square root of g of R", reads a table cell without its group, and skips a drawing in silence. With this skill the equation is read correctly, the cell comes with its headers, and the drawing has a description.](docs/before-after.svg)

Works with agents that load `SKILL.md` folders. Written and tried in Claude Code; not tried in Codex or ChatGPT.

## What it adds

General PDF and Office accessibility skills already exist, for example [pdf-accessibility-fixer](https://github.com/naimbh/pdf-accessibility-fixer) and [accessible-document-skill](https://github.com/tibbsa/accessible-document-skill). This one is only about the parts that are hard in STEM:

- a script that prints every equation as two speech rule sets say it, and flags known misreadings
- row and column headers for tables with two header levels
- figure descriptions that do not give away exam answers
- a list of questions for the author instead of silent guesses

- `triage.mjs`: sorts a folder of course files by effort, on your own computer
- `build.mjs`: LaTeX or Beamer to HTML with one command, with your figure descriptions kept in a separate file so they survive next term's edits

## Why these parts

Teachers describe the same problems in public: [20 to 30 hours on one file, with dozens more going back 15 years](https://www.alligator.org/article/2026/02/uf-faculty-react-new-accessibility-guidelines), [Beamer slides that cannot be tagged](https://www.dailycal.org/news/campus/administration/uc-berkeley-professors-scramble-to-meet-new-ada-regulations-by-end-of-month-deadline/article_a653a4de-1d5f-4356-a9f4-844b0cef97ee.html), and [converted pages that need cleaning by hand after every revision](https://arxiv.org/html/2603.28494v1).

## Tried on

Two Beamer lectures from Jim Hefferon's open *Linear Algebra* course, which use many custom commands. After adding 17 short definitions, 152 of 199 equations converted by themselves (109 of 136 and 43 of 63). The other 47 are listed by the script and need hand work. Notes with standard commands need much less.

## Install (Claude Code)

```
git clone https://github.com/Talgat20056/stem-pages-by-ear ~/.claude/skills/stem-pages-by-ear
cd ~/.claude/skills/stem-pages-by-ear/scripts && npm install
```

`build.mjs` also needs [pandoc](https://pandoc.org) 3.5 or later (some Linux packages are older), and `pdflatex` plus poppler for TikZ and PDF figures. `triage.mjs` needs poppler.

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
- The LMS version (`*.body.html`) has not been tried in Canvas, Blackboard or Moodle.
- Whole textbooks can run out of memory; convert one chapter at a time.
- It does not make a page legally compliant with the ADA, WCAG or PDF/UA.

## Licences

Code and instructions: MIT. `examples/three-samples.html` contains adapted course material under CC BY 4.0 and CC BY-SA 3.0; the credits are at the bottom of that page.
