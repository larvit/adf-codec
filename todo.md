# todo

## Scoring

`Score = 100 * V / (2**S + 8)`

`Bar = 0.1`

`Next ID = 226`

## Items

| ID | Release | Blocked by | Exempt | Item | L | E | I | R | S | Moves | Score |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 01a256c9-96f8-7230-a41d-4a3e59e3da7b | 0.5.0 |  |  | **Answer developer-community topic 41858 once 0.4.0 is published.** | 1 | 1 | 1 | 1 | 1 | 3 by 2, 6.2 by 2 | 5.8 |
| 01a256c9-96f8-7230-a41d-4a3fa7659221 | 0.5.0 |  |  | **Write a heading holding a node wiki markup cannot spell as `h1.` to `h6.` with that node's inline carry, rather than carrying the whole heading.** | 2 | 1 | 1 | 2 | 3 | 6 by 3, 11 by 2 | 4.4 |
| 01a256c9-96f8-7230-a41d-4a40ee1f4015 | 0.5.0 |  |  | **Give the directive tests and fixtures random UUID v7 ids in place of `a-1`, `a`, `x` and `h`.** | 2 | 1 | 1 | 2 | 3 | code health by 1 | 3.9 |
| 01a256c9-96f8-7230-a41d-4a41dc1fc9b0 | 0.5.0 |  | owner | **Reach the comprehension floor: move the reasoning behind the emitter's fallback and escape loops into the code that runs them, so each reads on its own.** | 3 | 1 | 2 | 4 | 7 | code health by 8 | 3.7 |
| 01a256c9-96f8-7230-a41d-4a42f4a5cbaa | 0.5.0 |  | decision | **Read `colspan` and `rowspan` on a cell of foreign HTML as the cell's spans.** | 2 | 1 | 2 | 3 | 2 | 12 by 3 | 3.3 |
| 01a256c9-96f8-7230-a41d-4a435192b5d8 | 0.5.0 |  |  | **Port `ci.sh`, `publish.sh`, `docker-runner.sh` and `mutation-tests/run.sh` to standalone Python scripts.** | 4 | 2 | 2 | 6 | 6 | code health by 3 | 2.6 |
| 01a256c9-96f8-7230-a41d-4a445eec7eb2 | 0.5.0 |  |  | **Settle by a reader panel how an image of empty `alt` in foreign HTML reads, an email's 1×1 tracking pixel among them, and read it so.** | 2 | 2 | 2 | 4 | 2 | 12 by 2 | 2.2 |
| 01a256c9-96f8-7230-a41d-4a450e87adf7 | 0.5.0 |  |  | **Write a `blockTaskItem` and a nested task list as HTML in `adfToHtml` and read them back in `htmlToAdf`, in place of the carry element.** | 2 | 2 | 2 | 4 | 3 | 6 by 2 | 1.8 |
| 01a256c9-96f8-7230-a41d-4a4692cfacfc | 0.5.0 |  | decision | **Place each node foreign HTML reads where Atlassian's schema allows it, as in a table inside a quote read to blocks the quote can hold.** | 2 | 2 | 2 | 4 | 4 | 12 by 3 | 1.6 |
| 01a256c9-96f8-7230-a41d-4a477f99ebf6 | 0.5.0 |  |  | **Check `htmlToAdf`'s reading of foreign HTML against a browser's parse of generated HTML in the gate, so an end tag HTML's parser implies is caught before a reviewer has to notice it.** | 3 | 2 | 3 | 6 | 4 | 12 by 3 | 1.6 |
| 01a256c9-96f8-7230-a41d-4a48e0f37cf7 | 0.5.0 |  |  | **Ship an online sandbox: a web page with two textboxes converting between ADF and markdown on the library's browser build.** | 3 | 2 | 1 | 4 | 6 | 3 by 6 | 1.3 |
| 01a256c9-96f8-7230-a41d-4a4928e01434 | 0.5.0 |  |  | **Read emphasis flanking by the whole character beside an astral symbol.** | 2 | 1 | 2 | 3 | 3 | 4 by 1 | 0.9 |
| 01a256c9-96f8-7230-a41d-4a4a34b706ed | 0.5.0 |  | owner | **Keep the release path publishing after npm retires bypass-2FA tokens.** | 3 | 2 | 4 | 7 | 4 |  | 0.0 |
| 01a256c9-96f8-7230-a41d-4a4bfc749151 | 0.6.0 |  | owner | **Ship a CLI.** | 3 | 2 | 1 | 4 | 7 |  | 0.0 |
| 01a256c9-96f8-7230-a41d-4a4c61a7d733 | 0.7.0 |  | decision | **Ship the calls between markdown and HTML, composed through ADF and each named by its flavour.** | 2 | 1 | 2 | 3 | 4 | 3 by 3 | 1.9 |
| 01a256c9-96f8-7230-a41d-4a4dabe6caa3 | 0.7.0 |  |  | **Read raw HTML in every markdown reader through `htmlToAdf`'s foreign-element mapping, in place of refusing it as `unmappable-html`.** | 3 | 1 | 3 | 5 | 5 | 4 by 4 | 1.5 |

## Renamed

- 0.2.1 renamed to 0.3.0

## Details

### 01a256c9-96f8-7230-a41d-4a3e59e3da7b. Answer developer-community topic 41858 once 0.4.0 is published.

Topic 41858 asks for ADF as plain text. `adfToPlainText` now writes tables, images, cards, extensions and expand titles, so the answer names what it writes. Post it only after 0.4.0 publishes (§Posts announcing a release wait for its publish). The post is the maintainer's (the maintainer, 2026-10-28). It sits in 0.5.0 because the post can only go out after 0.4.0 publishes, so no chunk of 0.4.0 can finish it.

### 01a256c9-96f8-7230-a41d-4a3fa7659221. Write a heading holding a node wiki markup cannot spell as `h1.` to `h6.` with that node's inline carry, rather than carrying the whole heading.

Today `adfToLosslessJiraWiki` carries a heading as a block whenever any inline node in it rides, such as a `status`, since `spec/wiki.md` lets an inline carry stand on its own only inside a paragraph. A Jira user then sees no heading where the document has one. Extend the paragraph rule to headings in `spec/wiki.md` → The carry, and in `headingSpelling` in `src/wiki/emit/spelled-blocks.ts`; item 195's reader must then read an inline carry inside a heading line too.

### 01a256c9-96f8-7230-a41d-4a40ee1f4015. Give the directive tests and fixtures random UUID v7 ids in place of `a-1`, `a`, `x` and `h`.

Technical principle: tests use random UUID v7 ids; `portable-markdown-to-adf.test.ts` already does.
Found by the technical-principles audit of item 78, 2026-10-05.

### 01a256c9-96f8-7230-a41d-4a41dc1fc9b0. Reach the comprehension floor: move the reasoning behind the emitter's fallback and escape loops into the code that runs them, so each reads on its own.

The scoring runs at f28819b4 (PR #249) averaged 5.88 and 5.63 overall, under the 7.0 floor; Self-sufficiency scored lowest, at 5.13 in the second run, then Locality at 5.25. Make these places, the ones the seats named most, easier to read:

- `src/markdown/emit/unspellable-runs.ts:223` `pairStanding` / `pairVerdicts`: all eight seats named it. The case analysis behind the two sweeps lives only in `docs/decisions.md`. State it in the types or the code as a named case table, one reason per row, with one vocabulary for the four standings and three verdicts.
- `src/markdown/emit/inline-line.ts:123` `settledLine`: all eight seats named it. The lossless writer and the portable reducer share it through three type parameters, and the read-back fixpoint it drives spreads over `inline-line.ts`, `line-escaping.ts` and `unspellable-runs.ts` with no file named for it. Give the fixpoint one home whose first comment states its invariant, with the 32-pass bound, why the loop ends before it, and its give-up visible where they hold.
- `src/markdown/emit/line-escaping.ts:99` `readBack`: say in the code why three escape passes suffice.
- `src/markdown/emit/adf-to-markdown.ts:142` `spellingMemo`: seven seats named it. A read drops the entry and a hit skips the walk's depth guards. Keep its take, ask and depth rebasing in one type whose name says a read uses the entry up, apart from the four look-alike result types at `:23`.
- `src/markdown/portable/inline-reduction.ts:204` `withoutEdgeWhitespace`: six seats named it. It is correct only while it agrees with `trimPass`, and nothing states or enforces that. Say in the code why it runs in rounds, what ends them, and what happens where it and `trimPass` disagree.
- `src/markdown/parse/inline-content.ts:11` `readInlineContent`: six seats opened it mistaking it for the shared inline reader, now in `src/markdown/inline/`. Give it a file name of its own.

Keep every output byte-identical: the round-trip properties and the CommonMark suite must pass unchanged.

### 01a256c9-96f8-7230-a41d-4a42f4a5cbaa. Read `colspan` and `rowspan` on a cell of foreign HTML as the cell's spans.

`readForeignHtml` (`src/html/parse/foreign/`) drops every attribute of a `<td>` and `<th>`, so a
table from an email or a CMS loses its merged cells and its columns shift. Revise
`docs/decisions.md` §Foreign HTML reads best effort and is never refused with it.

### 01a256c9-96f8-7230-a41d-4a435192b5d8. Port `ci.sh`, `publish.sh`, `docker-runner.sh` and `mutation-tests/run.sh` to standalone Python scripts.

Technical principle "Prefer a standalone Python script over a shell script": `AGENTS.md` §3 teaches
bash footguns (`&&` chaining under `||`, `tee /dev/stderr`) the port removes. A wrong line range in
`run.sh` mutates the wrong lines without failing, so the port tests how it reads diff hunks.

### 01a256c9-96f8-7230-a41d-4a445eec7eb2. Settle by a reader panel how an image of empty `alt` in foreign HTML reads, an email's 1×1 tracking pixel among them, and read it so.

Today `<img src="https://example.com/open.gif" width="1" height="1" alt="">` beside other text
reads as its URL, linked, and alone in its paragraph as a `mediaSingle`, by §An image reads as an
image only alone in its paragraph. Most marketing email ends in one. `alt=""` marks an image as
decoration in HTML (WHATWG HTML §4.8.4.4.4). The product-owner reviewer of item 137 asked whether
the audience expects that reading (README goal 6).

### 01a256c9-96f8-7230-a41d-4a450e87adf7. Write a `blockTaskItem` and a nested task list as HTML in `adfToHtml` and read them back in `htmlToAdf`, in place of the carry element.

The reader panel of §The HTML dialect expected a `blockTaskItem` as an `<li>` of two `<p>` and a nested task list as an inner `<ul>`. The writer panel's spellings left both on the carry, since a task item holds inline content alone. A writer panel settles the two spellings (AGENTS.md §7); the item takes it and writes the HTML both ways.

### 01a256c9-96f8-7230-a41d-4a4692cfacfc. Place each node foreign HTML reads where Atlassian's schema allows it, as in a table inside a quote read to blocks the quote can hold.

`readForeignHtml` (`src/html/parse/foreign/`) places a node where the HTML places it: a
`<table>` in a `<blockquote>`, a `<pre>` in a table header, an image in a list item. Jira's editor
refuses some of those documents. `spec/html.md` → "Other HTML" states today's reading in its last
paragraph. Which reading each misplaced node takes is a reader panel's pick.

### 01a256c9-96f8-7230-a41d-4a477f99ebf6. Check `htmlToAdf`'s reading of foreign HTML against a browser's parse of generated HTML in the gate, so an end tag HTML's parser implies is caught before a reviewer has to notice it.

An outside reviewer found that a `<head>` missing its end tag hid the whole body, and that a hidden
`<p>` missing its end tag hid what followed. No review pass or test raised either: the tests hold
hand-picked inputs, and which end tags HTML's parser implies is a long list nobody reads through.

The gate already starts Firefox to read the build. Generate foreign HTML with fast-check, let the
browser parse it, and compare the text the browser shows with the text of the document `htmlToAdf`
reads. A difference is a finding; where a decision makes the reading differ on purpose, the
generator leaves that input out and names the decision.

### 01a256c9-96f8-7230-a41d-4a4928e01434. Read emphasis flanking by the whole character beside an astral symbol.

Check whether `delimiterRunToken` (`inline-tokens.ts`) and `resolveEmphasis` (`line-escaping.ts`)
read one UTF-16 unit beside an astral symbol. A lone surrogate is neither punctuation nor symbol,
but CommonMark reads `😀` as punctuation. Where they do, read the code point, with a fixture per
direction.

### 01a256c9-96f8-7230-a41d-4a4a34b706ed. Keep the release path publishing after npm retires bypass-2FA tokens.

Lands after 2027-01-01, or after a release run fails on the token, whichever comes first: the
maintainer chose on 2026-10-02 to wait and see whether the retirement bites. It holds back no
release: when the rest of its release is done, it moves to the next. `0.1.0` published only once the
npm token carried **Bypass 2FA**: the account requiring no 2FA on writes was not enough, and npm
answered `EOTP` until the token itself bypassed. npm retires bypass-2FA tokens for direct publishing
around January 2027, leaving them `npm stage publish`, which a maintainer approves with 2FA. Trusted
publishing over OIDC replaces the token, and GitHub-hosted Actions support it. The release has run
there since 2026-10-04, still with the organization's `NPM_TOKEN`: the maintainer chose to keep the
token for now. The trade is the maintainer's: move `publish.sh` to trusted publishing, or to the
staged publish, which fits badly with publish-on-merge. Its Moves cell is empty: no README goal covers
the release path.

### 01a256c9-96f8-7230-a41d-4a4bfc749151. Ship a CLI.

Its Moves cell is empty: no README goal or persona covers a CLI yet. The chunk
proposes both (the maintainer, 2026-10-02), and they land in the README's `## Goals` and `##
Audience` with the CLI.

### 01a256c9-96f8-7230-a41d-4a4c61a7d733. Ship the calls between markdown and HTML, composed through ADF and each named by its flavour.

Waits until a consumer needs it. Which flavours get a composed call is this item's to settle; the
CommonMark spec suite runs against the one reading CommonMark, checked against the spec's expected
HTML. Where a composed call naming a markdown `Flavour` sits is this item's to settle.

### 01a256c9-96f8-7230-a41d-4a4dabe6caa3. Read raw HTML in every markdown reader through `htmlToAdf`'s foreign-element mapping, in place of refusing it as `unmappable-html`.

Waits until a consumer needs it. The change touches `inline-content.ts` and `markdown-to-adf.ts`,
places the comprehension seats found hard; leave each place it touches easier to read.
