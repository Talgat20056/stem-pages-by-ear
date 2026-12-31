# MathML that is spoken correctly

Found by running real equations through Speech Rule Engine 5 (MathSpeak and ClearSpeak). Other engines, such as MathCAT in NVDA, may word things differently, so treat this as a list of places to listen, not as a guarantee.

| Meaning | Write | Why |
|---|---|---|
| Product `gR` | `<mi>g</mi><mo>&#x2062;</mo><mi>R</mi>` | Without the invisible times (U+2062), ClearSpeak said "g of R" |
| Function `θ(t)` | `<mi>θ</mi><mo>&#x2061;</mo><mrow><mo>(</mo><mi>t</mi><mo>)</mo></mrow>` | U+2061 marks "function of", so it is not read as a product |
| `sin θ` | `<mi>sin</mi><mo>&#x2061;</mo><mi>θ</mi>` | Same reason |
| `∂u/∂t`, `∇p` | `<mi>∂</mi><mi>u</mi>`, `<mi>∇</mi><mi>p</mi>` | These are operators. An invisible times gives "partial differential times u" |
| Bold vector `u` | `<mi>𝐮</mi>` (U+1D42E) | Spoken "bold u". CSS bold is silent |
| `u · ∇` | `<mo>·</mo>` | MathSpeak says "dot", ClearSpeak says "times" |
| Divergence `∇ · u` | `<mi>∇</mi><mo>·</mo><mi>𝐮</mi>`, and say "divergence" in the text | ClearSpeak says "nabla times", which can be taken for a curl |
| `Re`, `Fr`, `Pr` | `<mtext>Re</mtext>` and explain the name in the text | ClearSpeak read `Re` as "real", also with `mtext` |
| Aligned steps | one `<math display="block">` per step | Long aligned blocks are hard to navigate by ear |
| Equation number | text next to the equation: "Equation 3.18" | A number inside the maths is read as part of it |

Group with `<mrow>` wherever sight does the grouping: numerators, denominators, exponents, bracketed terms.

Do not put a hand-written spoken sentence in `aria-label` on `<math>`. It replaces the structure, so the reader can no longer step through the fraction or send it to a braille display.
