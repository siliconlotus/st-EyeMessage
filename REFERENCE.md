# EyeMessage reference

Everything a message can say to EyeMessage, and how to restyle what it draws. For what the extension does and how to
use its settings, see the [README](README.md).

The model writes short plain tags, and EyeMessage draws them when the message is shown. Every object also answers to
the words a model is likely to reach for, none of them taught, and where a word already means something in web code,
that meaning wins: a `card` is a panel on a screen, `banner` is a look, and `<footer>` is the foot of the page.

- [Messages](#messages): texts, app messages, threads, live chats, emails
- [Screens](#screens): structure, looks and themes
- [Paper and signs](#paper-and-signs): kinds, faces, lines apart, newspapers, receipts, memos and telegrams, footnotes, pages and books
- [In any object](#in-any-object): colour, style, alignment, classes, callouts, Markdown
- [Your own messages](#your-own-messages): typed lines and slash commands
- [Styling](#styling): CSS
- [Development](#development)

## Messages

| Tag | Draws |
| --- | --- |
| `<sms from="Contact name">` | a phone text |
| `<dm app="App name" from="@handle" display_name="Display name">` | a direct message inside an app |
| `<thread>` | one conversation: the texts or app messages inside it share a panel, and emails share a card. `app` names its app once; `title` names a group |
| `<chat title="Channel or stream">` | a live text chat with many participants, one `Name: message` per line |
| `<email from="Sender" subject="Subject line">` | an email. Each file on it is an `<attachment>` inside |

```
<thread><sms from="Bob" time="9:41 PM">Running late.</sms>
<sms from="Bob">Ten minutes, I swear.</sms>
Seen 9:52 PM
</thread>
<thread app="Chatter"><dm from="@Dave_88" display_name="Dave R.">where are we meeting</dm>
<dm from="@Erin">the cafe</dm>
<dm from="@Dave_88">ten minutes</dm></thread>
```

Three kinds of name are kept apart:

- A **handle** (`from` on a `<dm>`) is the account's unique name in the app. Colour and grouping go by it.
- A **display name** (`display_name`) is the name that account chose to show. It is drawn beside the handle, and is only needed on the account's first message in a thread.
- A **contact name** (`from` on an `<sms>`) is the sender as the reader's own phone names them.

### Conversations

- Each `<thread>` is drawn on its own panel, so two conversations never read as one.
- A group that has a name carries it on the thread, as `<thread title="Book Club">` or `<thread app="Chatter" title="Book Club">`, and the name is drawn at the top of the panel. `name` and `display_name` are read the same way.
- `<thread app="sms">` is a thread of phone texts, the same as a thread with no app: it holds `<sms>` messages and shows no app name. A `<dm>` marked `app="sms"` is tolerated and drawn as a text.
- Messages outside a `<thread>` are grouped by who is in them.
- `time` is optional on any message.
- A plain line between the messages of a thread is drawn as a note.
- An email, document, sign, screen or live chat inside a thread is drawn as itself, outside the panel. With no messages before it, it carries the thread's title.
- Each sender gets a stable colour from a hash of the name.

### Emails

- The sender may be a name, an address, or both, as `from="Frank Stone <frank@example.com>"`; the address is drawn on its own line. `to` and `time` are optional.
- A file on the email is `<attachment filename="plan.pdf"/>` in its body (`name`, or the name between the tags, also works), drawn with an icon for its kind: by its extension, or by a Font Awesome file icon given as `icon="fa-file-pdf"`. An `attachments` attribute, a list with commas between, works too.
- A leading `RE:` or `FWD:` in the subject is drawn as a pill. A short last line that starts with a long dash or `--`, such as `— Frank`, is drawn as the sign-off.
- Emails that follow each other in a `<thread>` are drawn as one card, and so are emails outside one that follow each other on the same subject. A subject is shown once, until it changes; `RE:` and `FWD:` do not count as a change. A text, a screen or a plain line between two emails ends the card.
- Its colours come from the SillyTavern theme. The badge and the edge are in the sender's colour. `color` on the tag changes the edge, and `style` (inline CSS) changes anything else: `style="background:#fff;color:#222"` is a white page.

## Screens

`<screen title="What it is">` is anything else on a display, or the status window of a game-like System. It can be plain lines, or nested tags of the model's own naming. Nothing in it is predefined; each tag is drawn by its shape, and each section is a card:

```
<screen title="MV Corrigan · Engine Room" class="dashboard">
<heading>214°</heading><speed>11.2 kn</speed><rudder>3° port</rudder>
<engines><port value=88 max=100 chart=ring color="red" badge="Vibration"/><starboard value=74 max=100 chart=ring color="#3fc1ff"/></engines>
<tanks><fuel value=62 max=100 chart=column color="color-mix(in srgb, orange 70%, gold)"/><ballast value=40 max=100 chart=column color="blue"/><fresh_water value=85 max=100 chart=column color="#5fe0c0b3"/><lube_oil value=18 max=100 chart=column color="red" alert="Low"/></tanks>
<log><entry time="04:10">Bilge pump 2 cycled twice in ten minutes</entry><entry time="05:30">Chief Okafor took the watch</entry></log>
</screen>
```

- A tag with tags inside is a section, headed by its name (`visit_log` becomes "Visit log") or by its own words. A `<section>`, `<article>` or `<aside>` is a section whatever it holds, so one of only prose is still headed by its `title`. HTML's own parts of a page, those three and `<header>`, `<footer>`, `<nav>`, `<main>` and `<div>`, are headed only by a `title` or `name`, never by their tag.
- `bg` on a tag inside paints what it sits on, as `color` colours its words.
- Text written between the tags, or in HTML such as `<p>` or `<span>`, is a note with no label, in its place. So is a `<note>` that gives nothing but its words and its look, as `<note class="handwritten">Ask for Garrick</note>`; one with more to say, such as `author` or `badge`, is a field that shows it.
- A tag with `value` and `max` is a bar. Add `chart=ring` (or `donut`) to draw it as a ring instead, as in `<hp value=42 max=60 chart=ring/>`, `chart=column` (or `vertical`) to stand it up, or `chart=segments` to cut it into blocks: one for each unit up to a `max` of 20, otherwise ten.
- Short values next to each other sit side by side as boxes, except on a [receipt or a memo](#receipts-memos-and-telegrams): in even columns when they are about the same width, as a row of stats is, and otherwise each at its own width, a long value on up to two lines taking the room a short one does not need. Records of one name share each field's width, so their boxes line up. A long value written between short ones is drawn after them, so they sit together; the items of a list are never moved.
- Repeated tags are a list, and any other attribute is shown beside the item.
- `<bullet>` (or `<bullet_point>`, or an `<li>` outside a list) is a bulleted point, its words after a bullet; points next to each other make one bulleted list. A `<ul>` or `<ol>` stays HTML.
- A name of several words is kept whole when the closing tag repeats it: `<Donor ID>#12</Donor ID>`, or `<donor_id>`.
- `badge` and `alert` modify the value they are on, and are drawn as a lozenge beside it: `<grade badge="Gold +10%">A</grade>`.
- `<hr>` is a rule across. `<button>` is a button, its words in a box, and `<a>` or `<link>` a link; next to each other they make a row, as a dialog's or a menu's, and `disabled` greys one out. In a terminal a button is `[ OK ]`.
- A button or a link is a choice the reader can press: its `value`, or its words if it has none, goes into their reply box, on a line after anything already there, for them to edit and send. `<button value="I'll take the stew">Stew · 4 silver</button>`. Pointing at a choice shows its `value`. Only the latest message's choices can be pressed; an older menu is greyed and out of the keyboard's reach, as the story has moved past it. An `<a>` whose `href` is a web address (`https:` or `mailto:`), or that sits inside a sentence, stays a link in the writing instead.
- An `<h1>` to `<h6>` among the rows is a heading for what follows it, as a section's is.
- A terminal or a feed is written as plain lines and keeps its spacing. Tag-like text that is never closed and carries no attributes, such as `cp <from> <to>`, is read as plain lines too.
- `<system_window>`, as older chats have it, is drawn as a screen.

### Looks

`class` takes built-in looks, on a screen or any tag in it, combined as `class="banner pulse"` and each coloured by the tag's own `color`, else the accent:

- `banner`: a strip across, as on a web page, in big, bold, spaced capitals. On a screen it is lit, its words in the colour on a tint of it; on paper or a board it is printed, a solid band of the colour with the words cut out in black or white. Give a `bg` as well and that is the band, with `color` the words, as in CSS; `style` comes after both, so `style="border-color:gold"` outlines it.
- `hazard` (or `striped`): diagonal hazard stripes in the colour. A red alert is `class="banner hazard glow"`. On a `<table>`, `striped` (or `table-striped`) shades every other row instead, as in Bootstrap.
- `glow`: glowing text, and glowing rings and columns inside. A glowing banner glows as a whole, except on paper.
- `pulse`, `blink` and `flicker`: motion, one to a tag. The extension stops them for a reader whose system asks for less motion, unless a style forces them with `!important`.
- `cut`: two corners cut away, on the tag and the sections inside it. `brackets`: corner brackets. `scanlines`: lines across, as on an old screen. `ticks`: tick marks round the rings inside. `runes`: runes carved faintly under the words.
- `inline`, on a section: its fields as one strip, each a small label and its value, `AGE 41 · HEIGHT 6'0"`, flowing like text, in place of rows or boxes. The fields stay tags, so a model fills in the same ones each time. A bar or a section among them is drawn as usual. `stacked` with it, `class="inline stacked"`, puts each label above its value, the fields side by side.
- `breadcrumb` (or `path`, `trail`), on a field or a section: a path, `USA › Boston › Ladder 14`, its levels from the most general to the most particular. The levels are its attributes' values, then its text split at `/`, `>`, `›`, `»` or `→` (or a JSON list, for a level with a slash in it), then the values of the fields inside it, always in the order written, so `<location class="breadcrumb" country="USA">Boston / Ladder 14</location>` has a model name the country first. Anything inside that cannot be a level, such as a bar, is drawn after the path. Without the class, a value is never split.

The looks that work in any object, `caps`, `cursive` and the alignment classes, are under [In any object](#in-any-object).

### Themes

On the screen itself, `class` also takes a theme: `hud`, `dashboard` (a panel of gauges) or `terminal`, all three on dark ground. `console` draws a terminal, as it means in web code. A theme draws the screen and its sections in its own colours, so it looks the same in a light or a dark SillyTavern theme. A HUD writes its readouts in capitals; prose on it, such as a note, loose text or a value of more than about 60 characters, keeps its own case.

A theme is mixed from two colours the screen hands it: `color`, the colour the whole display is built from, and `bg`, the ground it sits on. `<screen class="terminal" color="crimson">` is a crimson terminal rather than a green one with crimson bars, and `<screen class="hud" color="amber" bg="#140b02">` is an amber HUD on near-black. Give a `bg` in the theme's own register: a theme's text follows the theme, not the ground. Both are taken as written, where a `color` on a tag *inside* the screen is mixed with the text colour so the mark reads on any theme. `style` on the screen still comes after both.

## Paper and signs

`<document>` is anything on paper, and `<sign>` anything posted, painted or carved. Both are built like a screen and take everything it does: nested structure, `color`, `bg`, `style`, `align`, `title-style` and `class`, built-in looks and saved styles included. They keep their own colours rather than the theme's, so on them `color` is the ink or the lettering and `bg` the paper or the board. Give only one and the other is chosen to read against it: `<sign color="navy">` gets a light board, `<document bg="black">` light ink.

### Kinds

Each kind is a tag of its own and a class word, so `<receipt>` is `<document class="receipt">` and a saved style named `receipt` restyles every one.

| Object | Kinds |
|---|---|
| document | letter, note, postcard, diary, journal, invitation; parchment, scroll (aged paper); receipt, invoice, bill, ticket (a narrow till roll); page, book (a page of a book); poem, verse; memo, report, contract, newspaper, poster, telegram, doc, paper |
| sign | chalkboard, blackboard (black slate in a wooden frame); whiteboard (in the theme's colours, in marker); gravestone, headstone, tombstone (cut stone); plaque (brass); placard, billboard, nameplate, noticeboard, neon, graffiti |
| screen | hud, dashboard, terminal, console (themes as well), status, stats, statblock, card, window, panel, monitor, display, interface, log, notification, phone |

### How it was made

A document's letterforms come from what made it: printed in a serif, `typed` in a typewriter face, `till` in monospace, `handwritten` in a hand. A kind implies none, so a plain `<letter>` is printed: the message says how it was made, as `<letter class="handwritten">` or `<receipt class="till">`, or the reader gives letters a face of their own in the panel. If several are named, the last wins. A part can be made otherwise than its paper, as a note scrawled on a printed flyer: `<note class="handwritten">` is written in a hand. On a labelled row only what was filled in takes it; the label stays in the paper's print.

`cursive` (or `script`) is joined handwriting, for a whole document or one line of it, so some characters can write in print and some in cursive: `<letter class="cursive">`, `<ps class="cursive">` in a note, or `<span class="cursive">` in any object.

### Written kinds

Some kinds are written on rather than filled in: a letter, a note, a postcard, a diary, a journal, an invitation, a page, a book, a poem (or verse), a newspaper, a whiteboard and a chalkboard. A tag written in one is a line of the writing, not a labelled row, and may take `color`, `style`, `class` and `align`. What has no written form is drawn as on any paper: a bar, a callout, a table. A kind named in `class=` brings its look, so `<memo class="letter">` is a written memo:

```
<whiteboard><title color="red">Plan</title><step>Vault at 02:10</step></whiteboard>
```

HTML stays HTML: `<span>`, `<b>` or `<u>` is inline, as written, and takes `color` too. Line breaks are kept, so a poem keeps its lines and its stanzas.

On a written kind, `align` aligns all the writing, as `text-align` does in CSS: `<poem align="center">`. On paper that holds structure, such as a form, it aligns only the title.

### Lines apart

Some lines are made apart from the rest, as on real paper, whatever made the body. Each is a line of its own, never a labelled row.

- `<header>` (or `<letterhead>`) is printed, in the till's face on a till roll.
- `<title>`, written first and holding only text, is the title, as on a web page, unless the tag has a `title` of its own. It takes `title-style`, then its own `class`, `color` and `style`. Anywhere else `<title>` is a field like any other.
- `<subtitle>` (or `<subheading>`, `<tagline>`) goes under the title and is aligned as it is.
- `<headline>`, `<subhead>`, `<byline>` and `<dateline>` are a news story's, aligned as the title is, on any object. See [Newspapers](#newspapers).
- `<signature>` is signed in a script.
- `<note>` is jotted on the paper, in its place and with no label, as text between the tags is, unless it has more to say than its words, such as an `author`.
- `<footer>` is printed small at the foot of the paper, wherever it was written. A `<header>`, `<footer>` or `<note>` that holds other tags is a section instead.

```
<document title="SUCCUBI & INCUBI LOCAL 69" align="center">
<subtitle>Provisional Member Handbook & Bylaws</subtitle>
<notice badge="MANDATORY">Read before third mark</notice>
<footer class="caps">In Solidarity & Sin · Asmodeus, Pres.</footer>
</document>
```

### Newspapers

A `<newspaper>` has its name large across the top, over a double rule: its `title`, or a `<masthead>` (or `<title>`) written first. The name is in a display serif, or the **Masthead** face you pick for Newspaper in **Edit styles…**, and `title-style` gives one paper's another, as `title-style="font-family:UnifrakturMaguntia"` does for blackletter. Its headlines are centred and its articles are writing, and another `<headline>` starts the next story. To make a newspaper of paper already in a message, give it the class: `<document class="newspaper">`.

```
<newspaper>
<masthead>The Eternal Times</masthead>
<headline>Mammon Declares Bank Holiday</headline>
<subhead>Champagne Reserves Exhausted by Noon</subhead>
<byline>By Lilith Vane, Financial Desk</byline>
The house of Lehman fell at dawn on Monday.
</newspaper>
```

### Receipts, memos and telegrams

These are laid out by what each value is, whatever tags hold it.

- A `<receipt>`, `<invoice>` or `<bill>` is set in lines, the thing on the left and its price on the right, with a rule over the `<total>` (or `<grand_total>`, `<amount_due>`). A line may be a tag of its own, `<bread>1.80</bread>`, an item with attributes, `<item qty="2" price="2.40">Milk</item>`, or an item holding a `<name>`, `<qty>` and `<price>`.
- A `<memo>` has its title large, then its `<to>`, `<from>`, `<date>` and `<subject>` a line each, a rule, and the message. A run of one other tag is a bulleted list.
- A `<telegram>` is a buff form, its fields side by side as blanks filled in, and its message, loose text or a `<message>`, in capitals on pasted strips.

How it was made is still for the message to say: `<receipt class="till">`, `<telegram class="typed">`.

### Footnotes

A footnote goes at the foot of any paper, under a short rule, above the footer.

- Written where it applies, it leaves a numbered mark there: `He died in 1822<footnote>Some say 1823.</footnote>.`
- Markdown's footnotes do the same: `[^1]` in the text, and `[^1]: Some say 1823.` on a line of its own. A note referred to twice keeps one number.
- A footnote that brings its own mark is set at the foot as written, with no mark added: `<footnote>* Ibid.</footnote>`, `<footnote>2. Ibid.</footnote>`, or `<footnote n="†">Ibid.</footnote>`.

### Pages and books

A `<page>` is a page of a book. Its title is the running head, in small capitals at the top, and its `page` (or `number`, `num`, `pg`) is the page number, centred under the foot. A book takes one too, as the page it is open at: `<book page=3>` numbers its pages from 3.

A `<book>` of prose is one page. A `<book>` of `<page>`s is one object: its pages sit two to a row where there is room, as an open book shows them, and one above another where there is not. The first page is on the left, except page 1, which opens on the right, as in a book. Pages are numbered on from the first, or from 1 if it has no number, and each takes the book's title as its running head unless it has its own. Text between pages is a note.

```
<book title="On the Summoning of Lesser Fiends">
<page>The circle must be closed before the third bell<footnote>Rung widdershins.</footnote>.</page>
<page>Chalk serves, though salt is preferred.</page>
</book>
```

## In any object

- `color` is a hex colour, with alpha if you like (`#ff000080`), a CSS colour function such as `color-mix(in srgb, red 60%, gold)` or `hsl(200 80% 60% / 0.7)`, or any of CSS's 148 colour names, such as `red` or `tan`. A name is shaded to suit the theme, except as the own `color` or `bg` of a document or a sign, which bring their own colours: there `black` is black. It colours a value, a bar, or a section's heading and lozenges; on a screen itself it is the accent.
- On an object itself, not yet on a value inside it:
  - `font` is its face: a face on your computer or any [Google Font](https://fonts.google.com), fetched as a style's are. It comes before the face its kind or its way of writing would have (`<letter class="typed" font="Courier Prime">`), and a face the extension knows brings its own spacing.
  - `label-font` is the face of its labels and section headings.
  - `accent` is its accent colour: a screen's bars and edges, a chalkboard's or whiteboard's frame.
- `style` is inline CSS, put as it is on the element's own box: a value's cell or row, a section's card, or the whole object. An image in it, with `url()`, may be embedded (`data:`) or a path from the root of your own SillyTavern, such as an image in a character's gallery, `url(/user/images/Kestrel/bridge.png)`. An image from any other site follows SillyTavern's **Forbid external media** setting, including a character's own override: where outside media is forbidden, the extension drops it, because SillyTavern itself never looks inside CSS.
- `title-style` is inline CSS for the title. `section-style` is inline CSS for every section inside the object, or inside the section it is on, so a look is written once: `<screen section-style="border-radius:0">`. A section's own `style` comes after it.
- `align` is `left`, `center`, `right` or `justify`. It places a value or a section's heading; on an object itself it places the title, or all the writing on a [written kind](#written-kinds). Justified text is hyphenated.
- `columns`, on an object or a section that holds other tags: how its short values are set. `columns="1"` gives each a line, `2` to `6` is even columns, fewer where they do not fit, and `auto` packs them by size. Sections inside follow it unless they have their own. Without it, an object is set as you chose for its kind under **Columns** in **Edit styles…**, or else a receipt, an invoice, a bill and a memo one per line and the rest `auto`. Any other number is a fact about the thing, and shown.
- `class` takes the screens' [looks](#looks), and on any tag also:
  - `caps` (or `smallcaps`): small capitals. `uppercase`: spaced capitals.
  - `cursive` (or `script`): joined handwriting.
  - `text-center`, `text-justify`, `text-start` (or `text-left`) and `text-end` (or `text-right`), or `center` and `justify`: where its text stands.
- An icon goes in any value, a level of a path or a lozenge, as the web writes one, `<i class="fa-solid fa-anchor"></i>`, or as a shortcode, `:fa-anchor:`: any of the free solid and brand [Font Awesome](https://fontawesome.com/search?ic=free) icons that come with SillyTavern. A name it does not have draws nothing.

### Callouts

Callouts are drawn as GitHub's Markdown draws them: a bar down the side on a screen or in a message, and a ruled box on paper, each with an icon and its word as its label.

| Tag | Also | Colour |
|---|---|---|
| `<notice>` | `<info>` | blue |
| `<tip>` | `<hint>` | green |
| `<important>` | | purple |
| `<warning>` | `<alert>` | amber |
| `<caution>` | `<danger>` | red |

A class, `type` or `level` naming another of them sets its level, as `<notice class="important">`, `color` sets its colour, and `name` or `title` its label. Its other attributes are lozenges on the label: `<notice badge="MANDATORY">`. In Markdown, `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` and `> [!CAUTION]` draw the same, and words after the marker are the label: `> [!NOTE] Heads up`.

### Markdown

Markdown works inside any object, as SillyTavern's own does not reach there: **bold**, *italic*, ~~struck~~, `` `code` `` (shown as written), links to the web (`[text](https://…)`), lists (a number may run straight into its item, as `1.**Bold**`), `#` headings, `---` rules, `>` quotes, callouts, footnotes and tables, their columns aligned as the rule under the head says.

### Your own styles

`<styles>` names your own CSS, for any tag to use with `class`: `<styles><warning>color:red;font-weight:bold</warning></styles>` and then `<fuel class="warning">Low</fuel>`. A style defined in any message lasts the whole chat, so the model writes it once; the model is told which names the chat already has. A later definition replaces an earlier one, and messages already on screen show it when they are next drawn, such as when the chat is reopened.

A tag can take several names, as `class="warning big"`; built-in looks come first, then named styles, then the tag's own attributes (`color`, `bg`, `font`, `accent`, `align`), then its own `style`. On an object itself a style's `color`, `background` and `font-family` are taken as the object's own colours and face, so `<letter class="club" color="maroon">` is maroon on the club's paper; on a screen, where `color` is the accent, a style's `color` stays its text colour. A style is also a tag of its own, drawn as a screen in that style, so `<wanted>` is `<screen class="wanted">`, unless its name is already a word: a tag, a kind, a built-in look, or an HTML element. `type` is read as `class`. The CSS is copied onto each tag as it is drawn, so it never reaches the rest of the page.

Saved styles are made and edited in **Edit styles…**, under **Your styles**, where the inside of `<club>…</club>` is the style's CSS. They are kept for every chat, so any message can use one, and **Keep** there saves one a message defined. The model is told a saved style's name, never its CSS, once a message or the Author's Note uses it with `class`, so a house style costs a word a turn in the chats that use it and nothing elsewhere. A `<styles>` definition in the chat replaces a saved one of the same name.

To give one character a hand of their own, name a face in a style and put the style on their notes: `<styles><ladyx>font-family:"Mrs Saint Delafield"</ladyx></styles>`, then `<letter class="ladyx">`. A face a style names is fetched from Google Fonts like any other (see the README's [Styles](README.md#styles)).

## Your own messages

Type a line in your message and it becomes a tag when you send:

```
text Bob: running late
text bob 10:29PM: hey
dm Dave on Chatter: on my way
dm Dave on Chatter as @alice: on my way
email Frank: Invoice | see attached
```

- `text` and `sms` mean the same thing.
- The recipient must start with a capital letter or `@`, or be a name already used in the chat's messages. Anything else is left alone as prose.
- A time may follow the recipient. `10:29PM` and `22:29` are the same; with no am or pm it is read as a 24-hour clock.
- `as @handle`, or `from @handle`, is remembered as one of your accounts and becomes the default for that app. Messages from any of your accounts are drawn as sent.
- Lines to the same person, one after another, are put in one `<thread>` when you send, so a double text is one conversation.

Leave the recipient out to reply to the most recent conversation of that kind:

```
email: thanks, got it
text: on my way
text 10:29PM: nearly there
dm: the cafe
```

- A text or app message goes to everyone else in that thread, on the same app and from your account there. A thread that has a `title` is answered by that name: `to="Book Club"`.
- An email goes to the sender of the last one, with its subject as `Re: …`. `email: New subject | message` sets your own.
- A recipient named earlier in the same message is the one a bare line after it answers.
- The word must be in lowercase, and there must be a conversation of that kind to answer. Otherwise the line is left alone as prose.

To post in a live chat yourself:

```
chat: anyone on tonight?
chat as Ace: anyone on tonight?
chat Guild Hall as Ace: selling ore
```

With no channel named, the line goes into the live chat most recently seen. The name you post under is remembered. A channel you name must already be in the chat, or start with a capital letter or `#`.

A game's channels can be named by kind, with or without "in":

```
chat party as Ace: ready when you are
chat in guild: anyone up for the cellar?
chat whisper to Bob: hey
```

The kind can also stand first: `party: …`, `guild as Ace: …`, `yell: …`, `whisper Bob: …`, `reply: …`. `chat` and these kind words must be typed in lowercase. A sentence that happens to start with one ("Party: four of us.") is left alone. These write the kind of channel and no title, as `<chat channel="party">`, since the line cannot know what the scene calls it; the model works out which chat that is.

### Slash commands

A slash command writes the tag into the message box without sending it. Every command starts with `eye-`, so typing `/eye` lists them all. Short names work too where SillyTavern has no command of that name.

| Command | Short | Writes |
| --- | --- | --- |
| `/eye-sms` | `/sms`, `/text` | a phone text |
| `/eye-dm` | `/dm` | a direct message inside an app |
| `/eye-email` | `/email` | an email |
| `/eye-chat` | | a line in a live chat |
| `/eye-party`, `/eye-guild`, `/eye-yell` | `/p`, `/g`, `/y` | a line in a game's party, guild or yell chat |
| `/eye-whisper`, `/eye-reply` | `/w`, `/r` | a whisper to one player, or a reply to the last one |

```
/sms Bob I'm gonna be late
/sms time=22:29 Bob hey
/dm chatter @Dave_88,@Erin anyone free tonight
/dm as=@alice chatter @Dave_88 on my way
/email subject="Invoice" Frank see attached
/eye-chat as=Ace anyone on tonight?
/p ready when you are
/w Bob hey
```

Leave the recipient out to reply to the most recent conversation of that kind, as with a typed line: `/sms on my way`, `/dm the cafe`, `/email thanks, got it`.

A command has no colon to mark where the recipient ends, so the first word is read as the recipient when it is in quotes or follows the rule for a typed line: a name already in the chat's messages, or one that starts with a capital letter or `@`. Anything else makes the whole text a reply. The tag lands in the message box, so a wrong guess is there to see before you send. `to=` settles it either way: `/sms to=bob hey` for someone new typed in lowercase, `/sms to=Bob Running late` for a reply that starts with a capital. With no conversation to answer, the first word is the recipient.

Several commands, one per line, are converted together. Several recipients make a group thread. Quote a name that has spaces: `/sms "Carol Jones" see you at 9?`.

## Styling

Everything is in `style.css`. SillyTavern prefixes message classes with `custom-`, so the bubble class `eye-sms` is `.custom-eye-sms`.

Override one contact by hand, using the name in lowercase with only letters and digits:

```css
.mes_text [data-from="bob"] { --element-bg: #7a2e4d; --element-fg: #ffffff; --element-name: #ffffff; --element-nick: #e08fb0; }
```

Theme one app's conversation panel the same way:

```css
.custom-eye-app-chatter { --element-app-accent: #c13584; background: #1a1016; color: #f5e9ef; }
```

Screens take their colours from your SillyTavern theme: the main text colour, shades of it for cells and lines, and the quote colour as the accent, unless you pick others for Screens in **Edit styles…**. To change them by hand:

```css
.custom-eye-screen { --element-ink: #dcdcd2; --element-accent: #58a6ff; }
```

A screen, a document or a sign also reads:

- `--element-layer`: the shade behind sections.
- `--element-line`: rules and borders.
- `--element-muted`: labels.
- `--element-font`: the font inside it. `--element-label-font`: its labels and section headings. In a screen, a style's own faces come before the reader's picks. `--element-label-scale`: how much larger or smaller those are drawn, `1.25` for a display face that runs small. A style that sets both `--element-font` and `font-family` draws what is inside in the first, and an object's title and plain lines in the second.
- `--element-radius`: the corners of its sections and cells.
- `--element-ticks`: a colour for tick marks round every ring inside, as `style="--element-ticks:#7fe8ff77"`.
- `--element-glow`: a filter for rings and columns, as `--element-glow:drop-shadow(0 0 4px #00e5ffaa)`.

Set in a named style, these make a house style for one place, as `<styles><club>--element-accent:#f2c335;--element-font:Georgia,serif;--element-radius:0;background:#080808;color:#f4f4f2</club></styles>`. The motion of the built-in looks is there to use as well: `animation:eye-pulse 2.4s infinite`, or `eye-blink`, or `eye-flicker`. These move as written whatever the reader's **Motion** is, unless it is off, which stops every animation; gentle softens only the built-in classes.

**Display element scale** writes `--eyemessage-scale`, so custom CSS can set it per chat or per character.

Every other object sets both its background and its text colour, so it reads the same on a light or a dark theme. Keep that pairing when you change one.

## Development

`render.js` has no SillyTavern imports. Its checks run with plain Node:

```bash
node test.mjs
```

To add a tag, add a row to `TAG_GUIDE` in `render.js` and a `.custom-eye-<tag>` rule in `style.css`. The renderer and the model's instructions both read that table.
