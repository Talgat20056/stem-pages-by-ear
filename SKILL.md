---
name: stem-pages-by-ear
description: Turn STEM course pages (PDF, scan, slides or LaTeX with equations, multi-level tables or diagrams) into HTML that a screen reader can follow, then check how the maths is actually spoken. Use whenever someone wants lecture notes, problem sets, exams or slides made accessible for blind or low-vision students, mentions ADA Title II, WCAG or a disability office for maths, physics, chemistry, engineering or statistics material, or asks for MathML, spoken maths, or long descriptions of scientific figures, even if they only say "make this PDF accessible". For tagging an ordinary text PDF without maths, tables or diagrams, a PDF tagging tool fits better.
---

# STEM pages by ear

The reader hears the page one item at a time and cannot glance back. Markup can be valid and still be spoken wrongly, so listening to the output (through the check script) is part of the work, not an extra.

Output: one HTML file plus a short review sheet for the person who owns the material. Never change the original.

## 1. Look at what you have

- Ask for the source first. With LaTeX, `pandoc in.tex -s --mathml -o out.html` usually gets prose and equations right for free. It is weak on multi-level table headers and gives figures no description, so rebuild those by hand (steps 3 and 4).
- With only a PDF or scan, render each page to an image and transcribe from the image. Use the PDF text layer to cross-check words and numbers; it loses fractions, exponents and table structure.
- List everything on the page before converting: margin notes, footnotes and captions are the parts that get lost. Place a margin note next to the paragraph it comments on, and link a footnote both ways.
- Course files can hold student names, grades or unpublished exams. Work locally where possible, and say so before sending such a page to any outside service.
- If the material is not the user's own, check that its licence allows an adapted copy, and keep the attribution.

## 2. Equations

Write MathML in the page (not images, not TeX). Read `references/mathml.md` before the first equation: it lists the patterns that sound wrong and how to fix them.

Keep the author's notation and equation numbers. Introduce multi-letter names in the text ("Re is the Reynolds number"), because speech engines guess at them.

## 3. Tables

- Give every data table a `<caption>`, column headers with `scope="col"`, row headers with `<th scope="row">`.
- For two header levels use `colspan` with `scope="colgroup"` on the upper level and `scope="col"` on the lower one. Drop empty spacer columns that were only there for looks.
- A table used only for layout becomes normal text or a list.

## 4. Diagrams and charts

- `alt`: one sentence saying what the figure is. Then a visible description in the page: parts in a sensible order, how they connect, every label used in the text.
- Charts: type, axes with units, range, the trend, and the data as a table when the values are readable. Do not read values off a chart more precisely than its gridlines allow; write "about".
- If the author already wrote a good description, keep theirs.
- Describe what is drawn, not the conclusion a student is meant to reach, or an exam figure will give away its answer.

## 5. Do not guess

A wrong sign that sounds confident is worse than a gap, because the listener cannot see that something is off.

- Unreadable: write `[unclear in the original]` in place, and list it in the review sheet.
- Looks like an author's mistake: keep it as printed and put a question in the review sheet. Do not fix it silently.

## 6. Check

```
cd <this skill>/scripts && npm install   # first time only, needs Node 22.22 or later
node check.mjs page.html [--source original.txt] [--out report.md]
```

It prints every equation as two speech rule sets say it, flags known misreadings, checks tables, images and page structure, runs axe-core, and with `--source` (text from `pdftotext`) lists numbers that are in the original but missing from the page. Fix errors, then read every spoken line yourself against the original image. The script cannot tell whether an equation is the right equation.

## 7. Hand over

Write the review sheet with these parts:

1. What was converted, from which pages.
2. Questions for the author (possible mistakes, unclear spots).
3. Equations, tables and figures that a subject expert should compare with the original.
4. What was checked: tools, and whether a screen reader user tried it. If nobody did, say that plainly.

Do not state that the page "complies" with WCAG, the ADA or PDF/UA. Automated checks find only part of the problems, and compliance is for the institution to decide.
