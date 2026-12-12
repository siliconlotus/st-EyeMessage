# Styles as objects: design

Status: settled, revision 5. Being built: steps 1–6 have landed. It replaces the Fonts and Colours folds built on `screen-styles`. Those
folds were never released, so nothing here needs a compatibility path.

Revision 2 takes in:
- the Fable review of revision 1;
- the decision that a kind implies no way of writing;
- the audit of built-in values, below.

Revision 3 replaces the panel's grid with a list of lines, each opening an editor window with a live sample, and
adds size as a property.

Revision 4 settles the open questions (see [Decisions](#decisions)) and takes in what landed in the checkpoint
before it: pages, books, poems, footnotes, callouts, and the footer and subtitle lines.

Revision 5, made while building, takes in:
- the tree as JavaScript classes;
- every kind named being a style on the object, as every class on an element is in CSS;
- [one renderer](#written-is-a-look), with written made a look rather than a structure.

## The idea

Every tag is an object, and its look is a method of the object.

- **The base class is Text.** A tag such as `<letter>` is a class that inherits from another
  (`Letter → Document → Text`), and it may add fields of its own, such as a signature.
- **The words in `class=` are mixins**, such as `typed`, `cursive`, `glow`, `hud` or `brimstone`. Any number can
  apply, to any object. An object draws the properties it understands and ignores the rest.
- **The attributes on the tag** (`color=`, `bg=`, `font=`) are the instance's own values.

Drawing an object is two calls on it:
- **Its HTML** comes from its structure: the fields its class reads, such as a sender, a thread or a signature.
- **Its CSS** comes from its properties: the class chain, then its mixins, then its own values.

**Every value is a default, and every default can be overridden at every level.** A built-in style sets defaults
only for the properties it is about:
- A surface such as parchment or a chalkboard is about its surface, so it has colour defaults.
- `handwritten` is about letterforms, so it has a font and no colour.
- `letter` is about structure, so it has no look at all.

## Words

These follow the vocabulary principle: tags are the words a model reaches for, and their web meanings win.

- **object**: a tag and its class. Every kind it names is a style on it, as every class on an element is in CSS:
  `<letter class="parchment">` is an aged letter, and a parchment book's pages are aged. It is drawn by one class,
  its tag's own kind or else the first named, which matters only where a class draws differently: a Book's spreads,
  a Page's number.
- **mixin**: a word in `class=`. An object takes any number of them.
- **property**: a setting with the same name everywhere: `font`, `label-font`, `color`, `bg`, `accent`.
- **attribute**: a property given on the tag, for this instance only.
- **field**: a part of an object's structure that its class reads, such as a sender, a header or a signature.
- **`style=`**: inline CSS, as on the web. A word naming a style goes in `class=`, never in `style=`.

## Classes

```
Text
├─ Surface                           built like a screen: holds structure, paints itself, takes looks and styles
│  ├─ Document (doc, paper)          sender line, title; tags inside are fields
│  │  ├─ Letter, Note, Postcard, Diary (journal), Invitation      written on: prose, signature, sign-off
│  │  ├─ Page, Poem (verse)          written on; a page has a running head and a folio
│  │  │  └─ Book                     a page, or a book of pages drawn as spreads
│  │  ├─ Memo, Report, Contract, Newspaper, Poster, Telegram
│  │  ├─ Parchment (scroll)          aged sheet, centred small-caps title
│  │  └─ Receipt, Invoice, Bill, Ticket     narrow roll, torn foot
│  ├─ Sign                           centred lettering
│  │  ├─ Chalkboard (blackboard), Whiteboard      written on
│  │  └─ Plaque, Gravestone (headstone, tombstone), Placard, Billboard, Nameplate, Noticeboard, Neon, Graffiti
│  └─ Screen (status, stats, statblock, card, window, panel, monitor, display, interface, log,
│     │        notification, phone, system_window)      title bar; tags inside are labelled fields
│     └─ Hud, Dashboard, Terminal (console)      the screen with that theme mixin: <hud> is <screen class="hud">
└─ Message                           sender, recipients, time, thread; in or out
   ├─ Dm                             a bubble; app, handle, display name
   │  └─ Sms                         a Dm whose app is the phone: <dm app="sms"> is <sms>
   ├─ Email                          subject; a card, not a bubble
   └─ Chat                           a title or channel; `Name: line` rows
```

- **The tree is JavaScript classes** in render.js: `class Book extends Page`. What a kind is comes from its class
  and the classes above it (`surface`, `maker`, `folio`, `colour`), and how an object is drawn is its class's
  `draw`, which Book and Chat override. A kind carries its own class and every kind above it: a book is
  `eye-k-page eye-k-book`, so the stylesheet styles pages once and books follow. Every other kind named in `class=`
  is carried the same way.
- **Synonyms** such as diary and journal are one class with two names.
- **Fields every paper may have**, drawn apart from its body: header (letterhead), subtitle, signature, footer,
  footnotes and folio. A signature is a field with a face of its own in the panel; the rest take the paper's.
- **Callouts** (notice, tip, important, warning, caution) are fields inside any object, not classes. They have one
  line in the panel, with a colour for each level.
- **A kind can be written as a tag or as a class on its base.** `<letter>` is `<document class="letter">`, as now.
- **Paper, board, display and bubble** are how each object is drawn in style.css. They are not mixins.
- **Written on** is a look, not structure: see [Written is a look](#written-is-a-look). The kinds marked "written
  on" in the tree have it by default.

**Kinds imply no way of writing.** `KIND_MAKER` goes. A plain `<letter>` is drawn in the document's face, the
printed one, until something says otherwise:
- the message, with `class="handwritten"`;
- or the reader, by giving Letter a hand font in the panel.

Receipts keep their narrow roll and torn foot, but not the till face. Because nothing is implied, the "implied way
of writing" level and the `eye-made` marker both go. Precedence is simply class chain, then mixins, then
attributes.

## Written is a look

Today a surface's body goes one of two ways, by its class's `written`:
- **as a form** (`structuredBody`): a tag inside is a field. `<applicant>Parsons</applicant>` is a row labelled
  Applicant, and `<hp value=4 max=8/>` is a bar;
- **as writing** (`writingHtml` and `runsIn`): a tag inside is a line of the writing, unlabelled.
  `<greeting>Dear Ann,</greeting>` is the line "Dear Ann,", and `<hp/>` is left as a raw tag.

The split buys one thing: a letter does not print "Greeting:" in front of the parts a model wraps in tags. That is a
matter of how fields look, so it becomes a look over one renderer.

**One renderer.** Every surface's body is read as structure. Free text between tags is writing, as the form's notes
are today. A body with no tags is still plain lines, as a terminal's is.

**The written look** (`eye-written`) sets fields as writing:
- a field's label is hidden, and its value is a line of the writing, in the object's face and leading;
- a field with attributes keeps them: `color`, `class`, `align`, `style`;
- a section is a paragraph break, not a ruled group;
- what has no writing form keeps its drawing: bars, chips, callouts, tables.

**Who has it.** The kinds marked "written on" in the tree have it as a class default, the way a kind has a look. The
reader can turn it on or off for any class in its editor, so a memo can be written and a letter a form. No word
for it is taught to the model yet; one may follow once the revision lands.

**What the structured renderer takes on from the writing renderer:**
- paragraphs, line breaks and Markdown in free text, which notes have only in part today;
- inline HTML kept inline (`<span>`, `<em>`, `<s>`), with `color=` on it;
- a field and text on one line, as in `<greeting>Dear Ann,</greeting> I hope you are well.`, where the text runs on
  after the field's line;
- the gap a blank line makes before a field;
- the header, subtitle, signature and footer lines and callouts, which `draw()` already reads.

Footnotes, the footer and the folio are taken out before either renderer, so they need nothing.

**What goes:**
- `writingHtml`. The `written` property stays only as a class's default for the look;
- `runsIn` for bodies. It stays for one-line writing apart from the body, such as a footnote or a footer.

Then nothing depends on an object being one class except a Book's spreads and a Page's number, where the first kind
named decides.

## Mixins

| Group | Mixins | About |
|---|---|---|
| Ways of writing | `printed`, `typed`, `handwritten`, `till` | Letterforms: a face and its corrections. `typed` and `till` also keep the spacing. Only the last one named applies (`makerOf`). |
| Hand | `cursive` (`script`) | Joined letterforms, on anything or on one line. |
| Effects | `banner`, `glow`, `pulse`, `blink`, `flicker`, `cut`, `brackets`, `scanlines`, `ticks`, `runes`, `caps` | Effects. |
| Layout | `inline`, `stacked`, `breadcrumb` (`path`, `trail`) | How fields are laid out. |
| Themes | `hud`, `dashboard`, `terminal` (`console`) | A whole look, palette included. Drawn only on screens; elsewhere they are ignored. |
| Named styles | anything in Saved styles or a chat's `<styles>` | The reader's and the model's own. |

**Ways of writing apply to every object.** Today they apply only to documents (style.css:387-399), so this widens
them to signs, screens and messages.

**Mixins on messages are accepted but not taught.** Today a bubble has no class hook (`bubble()`, render.js:320)
and neither has a live chat, so this is new.

**A named style used as a tag** is shorthand for the default object with that mixin: `<brimstone>` is
`<screen class="brimstone">`, as now. A style never has a base.

## Properties

| Property | Attribute | Instance variable | Class variable |
|---|---|---|---|
| font | `font=` (new) | `--element-font` | `--eye-font` |
| label font | `label-font=` | `--element-label-font` | `--eye-label-font` |
| colour | `color=` / `colour=` | `--element-paint` | `--eye-ink` |
| background | `bg=` / `background=` | `--element-ground` | `--eye-paper` |
| accent | `accent=` (new) | `--element-accent` | `--eye-accent` |
| size | none yet | none | `--eye-size` |
| bubble radius | none | none | `--eye-radius` (messages) |
| bubble tail | none | none | `--eye-tail` (messages: on or off) |

**Size** is a multiplier the reader gives a class in the panel, on top of Display element scale, which stays
global. It is separate from a face's size correction below, which evens faces out; this one is taste.

**Leading and size corrections belong to a face.** The font library holds them:
- size corrections go in `@font-face` as `size-adjust`;
- leading is a library value;
- a hand or cursive face takes `font-size-adjust: 0.5`, and a signature face takes `none`.

Whenever a face is set, from the panel or from `font=` (`libraryFace` is already in render.js), its leading and
adjust go with it, as `--element-leading` / `--eye-leading` and `--element-adjust` / `--eye-adjust`.

**How a colour is taken is part of each class's drawing.** Paper and boards take a colour exactly, and derive the
missing one of the pair for contrast. Screens and messages tune it to the reader's theme. A screen's accent
defaults to its colour, so a screen's `color=` still tints its accent, as now.

**Fields** keep the inline `color`, `style` and `class` they take now. `font=` and `accent=` on fields wait.

## Where values come from

For each property, from the weakest:

1. **The class chain.** A deeper class beats its base. Within a class, the reader's value beats the built-in one:
   - Built-in values: style.css.
   - The reader's values: the every-chat setting, then this chat's, merged in JS.

   The kind comes before the level, as agreed. A reader's Document paper does not repaint a receipt, whose
   built-in paper is its own; a reader's Receipt paper does.
2. **Mixins.** A mixin's drawing reads its own variable before the class's, so any value a mixin has beats the
   class. Its built-in value is the fallback, and the reader's value for that mixin is set on that variable. Two
   mixins that set the same property resolve by order in style.css.
3. **Named styles.** These stay inline, as now, after the built-in mixins.
4. **The instance's attributes:** `font=`, `color=`, `bg=`, `accent=`, then `style=`.

This chat's values are this chat's own, or its character's while Share with character is on.

## Emission

Built-in values **stay in style.css**. Generated rules hold only the reader's overrides.

### Class tier

- Built-in class values set `--eye-*` on the class's own selector. That selector's specificity is the class's depth:

  | Class | Selector | Specificity |
  |---|---|---|
  | Text | `:where(.custom-eye)` | (0,0,0) |
  | An object | `.custom-eye-document` | (0,1,0) |
  | A kind | `.custom-eye-document.custom-eye-k-receipt` | (0,2,0) |

  The tree is that deep and no deeper.
- A reader's class value is a generated rule with the same selector. It comes later, in the extension's sheet, so
  it beats the built-in value for that class, but never a deeper class's.
- The `.mes_text` prefix goes, so the panel preview matches too.
- When two kinds are named, such as `<letter class="receipt">`, the renderer keeps one `eye-k-` class: the tag's
  own kind, or else the first kind named.

### Mixin tier

- Each mixin's drawing rule in style.css reads `var(--element-X, var(--eye-<mixin>-X, var(--eye-X)))`. Examples:
  - `font-family: var(--element-font, var(--eye-face-hand, var(--eye-default-hand)))`
  - the themes' `--eye-hud-shell`, which already works this way.
- A reader's value for a mixin is a generated `:root` variable. That is what `faceRules` and `lookRules` already do.

### Instance tier

- Attributes become inline `--element-*` variables, as `--element-paint` and `--element-ground` are now.
- The contrast derivation still sees only the instance's colours (style.css:350-353), because class values live in
  `--eye-ink` and `--eye-paper`.

### Named styles

- Named styles stay inline, as Fable recommended. This keeps the sanitising, the scoping of a screen's own
  `<styles>`, and font loading from `style=`.
- `withStyle` is reordered so the named CSS comes first, then the instance's variables, then `style=`:
  - on an object box (render.js:409-411);
  - on a run (render.js:275), where a named style today follows the run's own `color`.
- So an attribute can beat a named style, a named style's `color`, `background` and `font-family` on an object box
  are rewritten to `--element-paint`, `--element-ground` and `--element-font`. The drawing then reads them, below
  the instance's own. Other declarations stay as written, and they still beat drawing: a named style remains the
  escape hatch.

### Fonts

Every face in a resolved value is loaded, under the rules already agreed:
- system faces never;
- Google faces fetched once, with their CSS cached for a month;
- the preview letters only when a list is opened.

## Audit of built-in values

Every value a built-in style sets, checked against what that style is about.

**Keep** means a default on its own subject. **Remove** means outside its subject. **Expose** means a fixed value in
the drawing that nothing can override today: it becomes a default on a property.

| Style | Value | Verdict |
|---|---|---|
| Document | paper `#f3ead8`, ink `#2b2118`, Georgia (printed) | Keep: the base object's palette and face. |
| Document, sender line and letterhead | printed face, small capitals | Keep: a letterhead is printed by definition. |
| Document, signature | the signature face, larger, `font-size-adjust: none` | Keep: a signature is signed. It becomes a field row in the panel. |
| Letter, Note, Postcard, Diary, Journal | the hand (`KIND_MAKER`) | **Remove**: a kind implies no way of writing. |
| Receipt, Invoice, Bill, Ticket | the till face (`KIND_MAKER`) | **Remove**, likewise. |
| Receipt… | paper `#fbfaf6`, narrow roll, torn foot | Keep. |
| Parchment | paper `#f1e2bd`, ink `#3a2412` | Keep: a surface's palette. |
| Parchment | the edge darkening and border mixed from a fixed `#8b6b3d` | **Expose**: mix from the paper and black, so a blue parchment darkens blue. |
| `handwritten` | ink `#22304f` | **Remove**: a hand is letterforms, not ink. |
| `handwritten` | a hand face, `font-size-adjust: 0.5`, size 1.08em, leading 1.5 | Keep, but the corrections move to the face, so a hand face set on Letter gets them too. |
| `typed`, `till` | a face, leading, kept spacing, smaller size | Keep. |
| `cursive` | a cursive face, `font-size-adjust: 0.5`, leading | Keep, with the corrections moved to the face. |
| Sign | board `#2a2f36`, lettering `#f0e9d6`, Gill Sans | Keep. |
| Chalkboard | slate `#1f2120`, chalk `#ecebe2`, a chalk face | Keep: chalk's letterforms are chalk's. |
| Chalkboard | a fixed frame `#7b5836` | **Expose**: becomes Chalkboard's default `accent`. |
| Whiteboard | a board from the theme, a marker face | Keep. |
| Whiteboard | a fixed rim `#a9adb3` | **Expose**: becomes Whiteboard's default `accent`. |
| Gravestone | stone `#8e918d` and `#2e302f`, a carved serif, light mixed from white | Keep. |
| Plaque | brass `#b38f42` and `#2c2210`, Georgia | Keep. |
| Plaque | a highlight tinted `#fff3d0` | **Expose**: mix the highlight from white, as Gravestone does. |
| Screen | the theme's text and quote colours, the system monospace | Keep. |
| `hud`, `dashboard`, `terminal` | their palettes | Keep: a theme is a whole look. They are already overridable. |
| Sms, Dm | the system sans; the sender's hue; your own bubble's blue | Keep. These are the contact and You colours. |
| Email | the system sans; a mark in the sender's hue | Keep. |
| Chat | `#18181b`, `#efeff1`, `#2f2f35`, `#adadb8`, all fixed | **Expose**: Chat gets class variables like the other objects. |
| Bars named hp, mana, stamina, xp | red, blue, green and gold | Keep: defaults on a field's own subject, overridable with `--element-bar`. |
| Alert chip | amber mixed from `#bd8c00` | Keep. |

## The panel

There is one fold, **Styles**. It is a list of the class tree and the mixins, one line to each, and each line opens
an editor window. Revision 3 replaces revision 2's grid of dropdowns and swatches: the user found that a mess, and
wanted to see a type and everything that can change about it together.

### The list

```
Styles
  Text                    Georgia   ■■   ✎
    Document              Georgia   ■■   ✎
      Letter    •         Caveat    ■■   ✎
      Receipt …
    Sign …
    Screen …
    Message …
  Ways of writing
    handwritten           Caveat         ✎
    typed, printed, till, cursive …
  Themes
    hud, dashboard, terminal        ■■   ✎
```

- **One line to each class, mixin and theme**, indented as the tree has it. Synonyms share a line.
- **Each line shows what is drawn now:** the face's name set in that face, and swatches of its colours, probed
  from a hidden sample as the Colours fold does now. A line shows only what its class uses.
- **A dot marks a class this chat has drawn**, so the ones in play are easy to find.
- **Subtrees fold.** Text, the four objects and the ways of writing are open.
- **✎ opens the editor.** The whole line does too.

### The editor

A SillyTavern popup for one class, mixin or theme.

- **At the top, a live sample:** the newest message of that class in this chat, or a built-in sample when there is
  none, drawn by the renderer itself. It is redrawn as each value changes. A mixin's sample is its default object
  with that mixin, such as a document with `class="handwritten"`.
- **The sample is padded:** where the newest message lacks a part the properties affect, such as a letter with no
  signature or a screen with no labels, the built-in sample's part is added to it, so every part is visible.
- **Under it, only the properties the class uses:** font, size, colour, background, accent, and, where the class
  has them, the label font (screens) and the signature face (paper). A message's editor also sets its bubble's
  shape: the corner radius and the tail. A surface's editor has a Written switch, which shows its fields as
  writing. Fonts are the select2 dropdowns already built.
- **A change applies at once**, as SillyTavern's own settings do, and each set property has a reset.
- **An unset property shows what it inherits**, as "Same as Document (Georgia)", and a set one has a reset button.
- **The Every chat / This chat switch** is in the window's header, so it is plain which level is being edited. It
  opens on the level last used.

### What stays where it is

- **Callouts** have one line, whose editor shows all five levels, each with its colour.
- **Contact colours, the You row and app icons** stay in the contacts list: they belong to people and apps, not
  to classes. `pickRules` and `youRule` are unchanged.
- **Saved styles** stay as CSS, where they are now.
- **Display element scale** stays the one global size.

## Storage

- **Every chat:** `ext.defaults`, as `{ name: { font, labelFont, color, bg, accent, size, radius, tail, written } }`, keyed by class, field
  (`signature`) or mixin.
- **Callouts** are kept under `callout`, as `{ note, tip, important, warning, caution }` colours.
- **This chat:** `defaults`, in the same shape, in the chat's set. It follows Share with character, and
  `layerPicks` merges it per name.
- **The font CSS cache** stays as `ext.faceCss`.
- **`fonts`, `looks` and `kinds`** are dropped, since they were never released.

## Behaviour changes users would notice

- **Existing chats:**
  - A plain `<letter>`, `<note>`, `<postcard>`, `<diary>` or `<journal>` is printed, not handwritten.
  - A receipt, invoice, bill or ticket keeps its roll but drops the till face.
- **Handwriting** is no longer blue-black. It takes the paper's ink.
- **Ways of writing** apply to signs, screens and messages, not only documents.
- **A letter can hold structure.** A bar, a callout or a table in a letter is drawn, where today a bar is left as a
  raw tag. A tag inside a letter takes a field's colour, class and alignment, as it does now.
- **Written can be set** for any class in the panel: a memo written as prose, or a letter shown as a form.
- **Messages accept `class=`**, for effects and named styles.
- **On object boxes and runs,** `color=`, `bg=` and `font=` beat a named style's colour, background and face.
  Today the named style wins.
- **Parchment's edges, the chalkboard frame, the whiteboard rim and the plaque highlight** follow the object's colours.
- **A live chat's colours** can be changed.

## Changes, by file

- **render.js**
  - Remove `KIND_MAKER`. `makerOf` reads only `class=`, and with no way of writing named the result is the
    class's own face.
  - Remove `eye-made`.
  - Every kind named in `class=` is an `eye-k-` class on the object, with the kinds above it.
  - One renderer for surface bodies; the written look replaces `writingHtml`.
  - Add the `font=`, `label-font=` and `accent=` attributes, with a library face's leading and adjust.
  - Reorder `withStyle` and rewrite a named style's three properties.
  - Give bubbles and live chats the mixin classes.
  - `kindRules` becomes `classRules(defaults)`; `lookRules` and `faceRules` read `defaults`. `KIND_ROWS` becomes
    the class tree.
- **style.css**
  - Drawing reads the three tiers.
  - Remove the blue-black ink.
  - Move the hand and cursive corrections to `--eye-adjust` and `--eye-leading`.
  - Expose the parchment edge, the chalkboard frame, the whiteboard rim and the plaque highlight.
  - Give Chat its variables.
  - Widen the ways of writing beyond `.custom-eye-document`.
- **fonts.js:** `SLOTS` shrinks to the mixins and the signature field. Library faces carry their adjust.
- **store.js:** `layerPicks` merges `defaults` per name. `Defaults` gains `written`, on or off.
- **structure.js:** the structured renderer takes on what the writing renderer did (see
  [Written is a look](#written-is-a-look)).
- **index.js:** `facesPanel` and `coloursPanel` become `stylesPanel`, the list, and `styleEditor`, the popup with
  its sample. `applyPicks` emits the three tiers.
- **test.mjs**
  - A letter, a handwritten letter, and a letter with a named style resolve as the order says.
  - Every test of a written kind passes on the one renderer: runs, gaps, colours on runs, callouts, a field and text
    on one line. A bar in a letter is drawn.
  - Built-in Receipt paper beats a reader's Document paper.
  - `color=` beats a named style's `color`.
  - An invitation is printed.
- **README:** the Fonts and Colours sections become one Styles section, and the Styling section explains the
  tree, mixins and order.

## Build order

`node test.mjs` stays green after each step. Steps 1–3 have landed.

1. **The class tree** as JavaScript classes replacing the `KIND_MAKER` and `WRITING` lookups. Remove the implied way of
   writing and `eye-made`. Update the tests that expect them.
2. **Audit fixes in style.css:**
   - remove the blue-black ink;
   - expose the fixed colours;
   - give Chat its variables;
   - widen the ways of writing.
3. **`defaults` storage**, with `layerPicks` merging it per name.
4. **One renderer and the written look.** The structured renderer takes on the writing renderer's cases, one test
   at a time, then written kinds switch to it and `writingHtml` goes.
5. **`classRules`**, the tiered variables, and leading and adjust taken from faces, one property at a time, font
   first.
6. **`stylesPanel`**, the list, replacing the two folds, then **`styleEditor`**, the popup and its live sample.
7. **The `font=`, `label-font=` and `accent=` attributes.**
8. **Mixin classes on bubbles and live chats**, and the bubble's radius and tail.
9. **The `withStyle` reorder and the named-style property rewrite.**

## Decisions

Settled 2026-12-12.

1. **A saved style named after a built-in word**, such as `letter`, beats the reader's panel values for Letter. It
   is inline, and keeping it so costs nothing.
2. **A named style's `color`, `background` and `font-family` are rewritten** into the instance variables, so a
   tag's own `color=`, `bg=` and `font=` beat it, as the order says, for every style.
3. **A change in the editor applies at once**, with a reset for each property.
4. **Size is per class**, a multiplier on top of Display element scale. A face's size correction stays separate.
5. **A message's editor sets font, size, default colours and the bubble's shape**: its corner radius and tail.
   Each person's own colour stays in the contacts list.
6. **The sample is the newest message of the class in this chat, padded** with the built-in sample's parts so every
   part the properties affect is visible; a built-in sample when the chat has none.
7. **Callouts have one line in the panel**, with a colour for each level.
8. **Written is a look over one renderer**, not a structure, and the reader can set it per class. Settled while
   building, after step 3.
