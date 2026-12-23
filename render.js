// EyeMessage renderer. Pure functions, no SillyTavern imports, so node can test them (see test.mjs).
import { cssValue, escapeHtml, htmlColours, parseAttrs, inlineMarks, lines, safeAlign, safeColour, exactColour, span, unescapeHtml, withStyle } from './html.js';
import { structuredBody, builtIns, namedCss, classNames, BUILT_INS, chatStyleNames, LINES, calloutOf, calloutHead, MAKER, makerOf, titleLine, isColumns, columnsOf } from './structure.js';
import { cleanName, libraryFace, faceRules } from './fonts.js';

/**
 * The tags, each with the form shown to the model and what it is for.
 * A new object needs a row here and a `.custom-eye-<tag>` rule in style.css; nothing else lists the tags.
 */
const TAG_GUIDE = {
    sms: ['<sms from="Contact name">', 'a phone text, one tag per message.'],
    dm: ['<dm app="App name" from="@handle" display_name="Display name">', 'a direct message in an app, one tag per message; `display_name` on the account\'s first message in a thread.'],
    chat: ['<chat title="Channel or stream">', 'a live chat with many people, one `Name: message` line each.'],
    email: ['<email from="Sender" subject="Subject line">', 'an email.'],
    document: ['<document from="Sender">', 'anything on paper. Kinds: letter, note, postcard, receipt, parchment, memo. Made: printed, typed, handwritten.'],
    sign: ['<sign>', 'anything posted, painted or carved. Kinds: chalkboard, whiteboard, gravestone, plaque.'],
    screen: ['<screen title="What it is">', 'anything else on a display: a terminal, a feed, an app, a record, a game-like System\'s status window. A terminal or a running feed stays as plain lines.'],
};

/** Tags the model may write. */
export const TAGS = Object.keys(TAG_GUIDE);

/** What each tag is called in the settings panel. */
export const TAG_LABELS = {
    sms: 'Texts', dm: 'App messages', chat: 'Live chats', email: 'Emails', document: 'Letters and documents',
    sign: 'Signs', screen: 'Screens',
};

// The examples carry most of the teaching; the prose says only what an example cannot show. Each line teaches
// several things at once, and across them the colours are written in every notation a model may use.
const SMS_EXAMPLE = `<thread title="Flat 4B"><sms from="Mara" time="9:41 PM">Running late. Save me the seat by the window?</sms>
Seen 9:43 PM
<sms from="Jun">Ten minutes, she swears.</sms></thread>`;
const EMAIL_EXAMPLE = `<thread><email from="Dr. Imogen Hale" subject="Re: Survey dates" time="8:02 AM">We've moved to the 14th. The boat can't take us any sooner.

— Imogen
<attachment>tide_tables_march.pdf</attachment></email></thread>`;
const DM_EXAMPLE = `<thread app="Signal"><dm from="@tobias" display_name="Tobias">Call me when you are free.</dm></thread>`;

const SCREEN_EXAMPLE = `Example, a screen with structure:
<screen title="MV Corrigan · Engine Room" class="dashboard" color="#ffb000" bg="#140b02" title-style="letter-spacing:0.2em" section-style="border-radius:0">
<styles><warn>text-shadow:0 0 6px currentColor</warn></styles>
<heading>214°</heading><speed>11.2 kn</speed><rudder>3° port</rudder>
<engines><port value=88 max=100 chart=ring color="red" badge="Vibration"/><starboard value=74 max=100 chart=ring color="#3fc1ff"/></engines>
<tanks><fuel value=62 max=100 chart=column color="color-mix(in srgb, orange 70%, gold)"/><ballast value=40 max=100 chart=column color="blue"/><fresh_water value=85 max=100 chart=column color="#5fe0c0b3"/><lube_oil value=18 max=100 chart=column color="#f00" alert="Low"/></tanks>
<log><entry time="04:10" class="warn">Bilge pump 2 cycled twice in ten minutes</entry><entry time="05:30">Chief Okafor took the watch</entry></log>
</screen>`;

const DOCUMENT_EXAMPLE = `<document title="FORM 66-B" class="typed" align="center" color="navy" bg="#e8eef5"><applicant>Nicholas Parsons</applicant><status badge="Pending">Unbound soul</status><sin_affinity value=84 max=100 chart=segments color="#d4203f"/></document>
<letter from="Mara" class="handwritten" color="#1d2a44">Dear Tobias,
I have been absolutely <span color="crimson">dying</span> to hear from you.
<signature>Mara</signature></letter>`;
const SIGN_EXAMPLE = `<sign color="gold" bg="#3b0d0dcc" class="glow">THE GILDED STAG</sign>`;

const HUD_EXAMPLE = `Example, a screen in a built-in theme, with built-in classes and one style of its own:
<screen title="ISV KESTREL // BRIDGE" class="hud cut">
<styles><hot>color:#ff3b3b;text-shadow:0 0 8px currentColor</hot></styles>
<condition class="banner hazard glow pulse" color="#ff3b3b" alert="Hull breach · Deck 4">Red alert</condition>
<shields><fore value=34 max=100 chart=ring color="#ff3b3b"/><aft value=91 max=100 chart=ring/><port value=78 max=100 chart=ring/><starboard value=80 max=100 chart=ring/></shields>
<power><engines value=6 max=10 chart=column/><weapons value=9 max=10 chart=column color="#ff3b3b"/><shields value=8 max=10 chart=column color="#5ab0ff"/><life_support value=3 max=10 chart=column color="#ffb000" alert="Rerouted"/></power>
<hull value=62 max=100 chart=segments color="#ffb000"/>
<breach class="breadcrumb">Deck 4 / Aft / Compartment 4Z01</breach>
<targeting color="#ff3b3b"><contact class="hot flicker">Raider</contact><range>4.2 km</range><bearing>032°</bearing><lock value=87 max=100 chart=segments badge="Locked"/></targeting>
<comms><msg time="T+00:14">Raider hailing on open channel</msg><msg time="T+00:31">Damage control team to deck 4</msg></comms>
</screen>`;

/**
 * The instructions injected into the system prompt, for the tags that are switched on. Each tag brings
 * its own line, and its example where it has one; the notes on threads come with texts and app messages.
 * {{user}} is filled in by SillyTavern.
 * @param {string[]} [tags] The tags to teach. Defaults to all of them.
 * @param {{hud?: boolean, styles?: string[]}} [options] hud: also show the advanced HUD example with the screen one.
 *   styles: the names of the styles already defined in the chat.
 * @returns {string} Empty when no tag is taught.
 */
export function instructionFor(tags = TAGS, { hud = false, styles = [] } = {}) {
    // Names from the chat go into the system prompt, so only plain short ones, and not too many.
    const defined = styles.filter(name => /^[a-z][\w-]{0,31}$/i.test(name)).slice(0, 20).map(name => `\`${name}\``).join(', ');
    const taught = TAGS.filter(tag => tags.includes(tag));
    if (!taught.length) return '';
    const has = tag => taught.includes(tag);
    const messages = has('sms') || has('dm');
    // The objects built on one surface, by the names of those taught: what they hold is said once, for all.
    const surfaces = ['screen', 'document', 'sign'].filter(has);
    const objects = surfaces.length === 1 ? `A ${surfaces[0]} holds more than words:`
        : `${surfaces.map((tag, i) => `${i ? (i === surfaces.length - 1 ? ' and a ' : ', a ') : 'A '}${tag}`).join('')} hold the same things:`;
    const kinds = has('document') ? 'Kinds and makers go in `class`, as `class="letter typed"`, and a kind may be the tag itself: `<letter>`.'
        : has('sign') && 'A kind goes in `class`, or is the tag itself: `<chalkboard>`.';
    const threads = messages ? `Texts and app messages go in one \`<thread>\` per conversation${has('email') ? ', and so does an exchange of emails' : ''}.`
        : has('email') && 'An exchange of emails goes in one `<thread>`.';
    return [
        `[Diegetic Artifacts: Tags]
When someone in the scene reads or looks at a written or on-screen thing, give its words inside one of these tags, where a blockquote would otherwise go. Inside the tag go only the object's own words, in its writer's voice; narration stays outside. A turn in which nobody reads anything uses none.`,
        [...taught.map(tag => `- \`${TAG_GUIDE[tag][0]}\` ${TAG_GUIDE[tag][1]}`), kinds].filter(Boolean).join('\n'),
        [threads, messages && `{{user}}'s own messages appear in the history as \`<sms to="…">\` or \`<dm to="…">\`.`].filter(Boolean).join(' '),
        surfaces.length && `${objects} nested tags of your own naming, one fact to a tag, and \`color\`, \`bg\`, \`align\`, \`style\` and \`class\` on any tag. Charts: \`chart=ring\`, \`column\` or \`segments\`, else a bar. Looks for \`class\`: banner, hazard, glow, pulse, blink, flicker, cut, brackets, scanlines, ticks, runes, caps, uppercase, inline, stacked, cursive${has('screen') ? '; on a screen, also the themes hud, dashboard and terminal' : ''}. \`<styles>\` names your own CSS for the whole chat: define each style once, and never repeat it. \`<button value="…">\` and \`<a>\` are choices {{user}} can press, which put the value, or the words, in their reply: use them only where the thing itself offers choices, such as a menu, a shop or a dialog.`,
        surfaces.length && defined && `Styles already defined in this chat, to use with \`class\`: ${defined}.`,
        messages && `Example, ${has('sms') && has('dm') ? 'two conversations' : 'a conversation'} in one turn:\n${has('sms') ? 'Two people answer' : 'A friend answers'} while the kettle is still filling.\n${[has('sms') && SMS_EXAMPLE, has('dm') && DM_EXAMPLE].filter(Boolean).join('\n')}`,
        has('email') && `Example, an email:\n${EMAIL_EXAMPLE}`,
        has('screen') && SCREEN_EXAMPLE,
        (has('document') || has('sign')) && `Example, ${[has('document') && 'paper', has('sign') && 'a board'].filter(Boolean).join(' and ')}:\n${[has('document') && DOCUMENT_EXAMPLE, has('sign') && SIGN_EXAMPLE].filter(Boolean).join('\n')}`,
        has('screen') && hud && HUD_EXAMPLE,
    ].filter(Boolean).join('\n\n');
}

/** Number of sender hues. style.css defines one `.custom-eye-hue-N` class per bucket. */
export const HUES = 24;

/**
 * The class tree. Every object is a class, and every kind of object a subclass of it, so what a kind is comes from
 * its class and the classes above it: a book is a page, which is written on, which is paper, which keeps its own
 * colours. A class's word is its name in lowercase; `words` are its other names, one class under several.
 *
 * Every word is a tag of its own and a class word, so <receipt> is <document class="receipt">, and a saved style
 * of that name restyles every one. None is taught, so they cost nothing in the instruction. Where a word already
 * means something in web code, that meaning wins: a card is a panel on a screen, not a greeting card. No word is the
 * name of an HTML element, so markup stays markup. A former name that older chats still hold (system_window) is one.
 *
 * Text and Document shadow the browser's own classes of those names: this module uses neither.
 */
class Text {
    /** Its other names. Read with ownWords: a class's names are its own, not its subclasses'. */
    static words = [];
    /** Written on: it has the written look, which sets its fields as lines of the writing rather than a form's
     *  labelled rows. A look like any other; this is only its default. */
    static written = false;
    /** Built like a screen: it holds structure, and may paint itself and take looks and styles. */
    static surface = false;
    /** The way of writing its face is, unless the message names one: the old panel's fallback for a kind's face. */
    static maker = null;
    /** Whether it has a page number of its own. */
    static folio = false;
    /** The columns its short values are set in: 'auto' packs them into boxes side by side, 1 gives
     *  each a line, and 2 to 6 is even columns, at most that many. This is only its default. */
    static columns = 'auto';
    /** Whether it is laid out by what each value is: a price, a total, the message. */
    static parts = false;
    /** A colour as given, tuned to the reader's theme. */
    static colour(value) { return safeColour(value, this.surface); }
}

// A <title>, or a <masthead>, holding only text, before anything else in the object but the <styles> it may name.
const TITLE_FIRST = /^((?:\s*<styles>[\s\S]*?<\/styles>)*)\s*<(title|masthead)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([^<]*)<\/\2>/i;
/** An object's leading <title>, and its body without it. A newspaper's may be its <masthead>; a ship's is a field. */
const titleFirst = (rawBody, cls) => {
    const m = TITLE_FIRST.exec(rawBody);
    return m && (cls === Newspaper || m[2].toLowerCase() === 'title') && { attrs: parseAttrs(m[3]), text: m[4], body: m[1] + rawBody.slice(m[0].length) };
};
/** A screen, a document and a sign are built alike; they change only its defaults. */
class Surface extends Text {
    static surface = true;
    /** Anything not drawn as a conversation, in a container of its own. */
    static draw(a, rawBody, w, own, group = '') {
        const top = span('eye-thread', span('eye-group', escapeHtml(group))
            + span('eye-to', w.outgoing && a.to ? `To ${escapeHtml(people(a.to).join(', '))}` : ''));
        const align = safeAlign(a.align ?? a['text-align']);
        const placed = align && align !== 'justify' && `text-align:${align}`;
        // A <title> written first is the object's title, as <title> is a page's in HTML, unless it has one already.
        const given = !subjectOf(a) && titleFirst(rawBody, this);
        const title = given ? titleLine(given.attrs, given.text, [placed, a['title-style']].filter(Boolean).join(';'))
            : withStyle(span('eye-title', escapeHtml(subjectOf(a))), placed, a['title-style']);
        // A page's number is its own attribute; on other paper a number is something else, such as a form's.
        const { text: body, foot, marks } = takeFoot(given ? given.body : rawBody, this.folio ? folioOf(a) : '');
        // Drawn as text, a <styles> block would show its CSS; its definitions are read from the message itself.
        const text = body.replace(/<styles>[\s\S]*?<\/styles>/gi, '');
        const inside = structuredBody(body, { sectionStyle: a['section-style'], columns: columnsOf(a) ?? settingOf(this, 'columns'), parts: this.parts }) ?? bodyHtml(text, htmlColours);
        return `\n\n${boxOpen(this, a, w, true)}${top}${w.head}${title}${marks(inside)}${foot}</div>\n\n`;
    }
}

/** A screen sits on the reader's theme, so its colours are tuned to it. Its themes are mixins as well. */
class Screen extends Surface {
    static words = ['status', 'stats', 'statblock', 'card', 'window', 'panel', 'monitor', 'display', 'interface', 'log',
        'notification', 'phone', 'system_window'];
}
class Hud extends Screen {}
class Dashboard extends Screen {}
class Terminal extends Screen { static words = ['console']; }

/** Paper and boards have colours of their own, so theirs are the names exactly as CSS has them. */
class Document extends Surface {
    static words = ['doc', 'paper'];
    static maker = 'printed';
    static colour(value) { return exactColour(value); }
}
class Letter extends Document { static written = true; }
class Note extends Document { static written = true; }
class Postcard extends Document { static written = true; }
class Diary extends Document { static words = ['journal']; static written = true; }
class Invitation extends Document { static written = true; }
class Page extends Document { static written = true; static folio = true; }
class Book extends Page {
    /** A book that holds pages is drawn as its pages; one that holds none is a page itself. */
    static draw(a, rawBody, w, own, group) {
        return /<page\b/i.test(rawBody) ? bookHtml(a, rawBody, w, own) : super.draw(a, rawBody, w, own, group);
    }
}
class Poem extends Document { static words = ['verse']; static written = true; }
class Memo extends Document { static columns = 1; static parts = true; }
class Report extends Document {}
class Contract extends Document {}
class Newspaper extends Document { static written = true; }
class Poster extends Document {}
class Telegram extends Document { static parts = true; }
class Parchment extends Document { static words = ['scroll']; }
class Receipt extends Document { static columns = 1; static parts = true; }
class Invoice extends Document { static columns = 1; static parts = true; }
class Bill extends Document { static columns = 1; static parts = true; }
class Ticket extends Document {}

class Sign extends Surface {
    static colour(value) { return exactColour(value); }
}
class Chalkboard extends Sign { static words = ['blackboard']; static written = true; }
class Whiteboard extends Sign { static written = true; }
class Plaque extends Sign {}
class Gravestone extends Sign { static words = ['headstone', 'tombstone']; }
class Placard extends Sign {}
class Billboard extends Sign {}
class Nameplate extends Sign {}
class Noticeboard extends Sign {}
class Neon extends Sign {}
class Graffiti extends Sign {}

/** Drawn as a conversation: grouped with the messages around it, so drawn where they are gathered. */
class Message extends Text {}
class Dm extends Message {}
class Sms extends Dm {}
class Email extends Message {}
class Chat extends Message {
    static draw(a, rawBody, w, own, group = '') {
        // `title` is the channel's own name. `channel` only says what kind it is ("party", "whisper"),
        // which is all a game's chat command knows; the heading is then made from that.
        const kind = (a.channel || '').replace(/^./, c => c.toUpperCase());
        const heading = a.title || group || [kind, a.to && `to ${people(a.to).join(', ')}`].filter(Boolean).join(' ');
        return `\n\n${messageOpen('<div class="eye eye-chat">', Chat, a)}${span('eye-title', escapeHtml(heading))}${chatRows(rawBody, own)}</div>\n\n`;
    }
}

/** The objects, each a tag the model is taught, by word; and every kind of object. */
const OBJECTS = [Sms, Dm, Chat, Email, Document, Sign, Screen];
const KIND_CLASSES = [Hud, Dashboard, Terminal, Letter, Note, Postcard, Diary, Invitation, Page, Book, Poem, Memo, Report, Contract,
    Newspaper, Poster, Telegram, Parchment, Receipt, Invoice, Bill, Ticket, Chalkboard, Whiteboard, Plaque, Gravestone, Placard,
    Billboard, Nameplate, Noticeboard, Neon, Graffiti];
const wordOf = cls => cls.name.toLowerCase();
const ownWords = cls => Object.hasOwn(cls, 'words') ? cls.words : [];
const parentOf = cls => Object.getPrototypeOf(cls);
const OBJECT = Object.fromEntries(OBJECTS.map(cls => [wordOf(cls), cls]));
/** A kind's own object: the nearest class above it that is a tag. */
const objectOf = cls => OBJECTS.includes(cls) ? cls : objectOf(parentOf(cls));
/** The kinds from an object down to this one: a book's are page and book. */
const kindChain = cls => OBJECTS.includes(cls) ? [] : [...kindChain(parentOf(cls)), wordOf(cls)];
/** Each kind by every word for it. */
const KIND = Object.assign(Object.create(null), Object.fromEntries(KIND_CLASSES.flatMap(cls => [wordOf(cls), ...ownWords(cls)].map(word => [word, cls]))));
/** Every word for each object: its kinds' and its own other names. */
export const KINDS = Object.fromEntries(['document', 'sign', 'screen'].map(tag => [tag,
    [...Object.keys(KIND).filter(word => wordOf(objectOf(KIND[word])) === tag), ...ownWords(OBJECT[tag])]]));
const ALIAS = Object.fromEntries(Object.entries(KINDS).flatMap(([tag, words]) => words.map(word => [word, [tag, word]])));
/** What an object is drawn as: the tag's class, or the first kind of it its class names, the tag's own first.
 *  What it is drawn as must be one class, since a body is prose or a form; its styles are all it names. */
const classOf = (tag, a) => classNames(a).map(word => KIND[word]).find(cls => cls && objectOf(cls) === OBJECT[tag]) ?? OBJECT[tag];

/** The names of HTML elements, which a message may hold as markup. No alias or style takes one as a tag. */
export const HTML_ELEMENTS = new Set(`a abbr acronym address applet area article aside audio b base basefont bdi bdo big
    blink blockquote body br button canvas caption center cite code col colgroup data datalist dd del details dfn dialog
    dir div dl dt em embed fieldset figcaption figure font footer form frame frameset g h1 h2 h3 h4 h5 h6 head header
    hgroup hr html i iframe img input ins kbd label legend li link main map mark marquee math menu meta meter nav nobr
    noembed noframes noscript object ol optgroup option output p param path picture plaintext pre progress q rp rt ruby
    s samp script search section select slot small source span strike strong style sub summary sup svg table tbody td
    template textarea tfoot th thead time title tr track tt u ul var video wbr xmp`.split(/\s+/));

// A way of writing its class names (MAKER) sets its letterforms. With none named, its class's face is drawn,
// which for paper is printed. A kind implies none.
// The reader's values by class word, as the Styles window sets them. What the drawing itself reads of them, whether a
// class is written and how many columns it is set in, comes before the class's own and is inherited as it is.
let readerValues = {};
/** Takes the reader's values by class; one set for a class is its and the classes' under it. */
export const setReaderValues = (defaults) => { readerValues = defaults ?? {}; };
const VALID = { written: value => typeof value === 'boolean', columns: isColumns };
/** A class's value for a field: the reader's for it or the nearest class above with one, else its own. */
const settingOf = (cls, field) => {
    for (let at = cls; at; at = parentOf(at)) {
        const value = Object.hasOwn(readerValues, wordOf(at)) ? readerValues[wordOf(at)]?.[field] : undefined;
        if (VALID[field](value)) return value;
        if (Object.hasOwn(at, field)) return at[field];
    }
};
const writtenOf = cls => settingOf(cls, 'written');
/** Whether objects of this kind are written now, by its row's key. */
export const isWritten = key => writtenOf(KIND[key] ?? OBJECT[key]);

// A saved style is a tag too, drawn as a screen of that style, unless its name is already a word: a tag, a kind,
// a built-in look, a maker or an HTML element. Such a style still works as a class.
const RESERVED = new Set([...TAGS, 'thread', 'styles', ...Object.keys(ALIAS), ...BUILT_INS, ...Object.keys(MAKER), ...HTML_ELEMENTS]);
/** Whether a name is already a word of its own, so a style of that name is only a class. */
export const isReserved = name => RESERVED.has(name);
const styleTags = () => chatStyleNames().filter(name => /^[a-z][\w-]*$/.test(name) && !RESERVED.has(name));

// The tags to find: the taught ones, their kinds, and the chat's styles. The attribute part allows ">" inside a
// quoted value, e.g. subject="Q3 > Q2". Built again only when the chat's style names change.
let tagRe, tagReFor;
function tagPattern() {
    const names = [...TAGS, 'thread', ...Object.keys(ALIAS), ...styleTags()].join('|');
    if (names !== tagReFor) [tagRe, tagReFor] = [new RegExp(`<(${names})\\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\\s\\S]*?)</\\1>`, 'gi'), names];
    return tagRe;
}
const CHAT_LINE = /^([^:\n]{1,32}?):\s+(\S.*)$/;

// Code: a fenced block, or a span in backticks on one line. A tag in code is quoted, not written: "use the `<screen>` tag".
const CODE = /(```|~~~)[\s\S]*?\1|(`+)[^`\n]+?\2(?!`)/g;

/**
 * The tags in a text, outside code, each as [whole, tag, attributes, body] with its index, as matchAll gives them.
 * Matching runs on a copy with the "<" in code and in <styles> hidden; what is returned is the text itself. A
 * style's definition is read, not drawn, though its name may be a tag.
 */
const hide = inside => inside.replace(/</g, '\u0001');
function* tagsIn(text) {
    const masked = (text.includes('`') || text.includes('~~~') ? text.replace(CODE, hide) : text)
        .replace(/(<styles>)([\s\S]*?)(?=<\/styles>)/gi, (_, open, inside) => open + hide(inside));
    for (const m of masked.matchAll(tagPattern())) {
        const end = m.index + m[0].length;
        const bodyStart = end - m[1].length - 3 - m[3].length;
        const found = [text.slice(m.index, end), m[1], text.slice(m.index + 1 + m[1].length, bodyStart - 1), text.slice(bodyStart, end - m[1].length - 3)];
        found.index = m.index;
        yield found;
    }
}

// The address an email sender may have after the name: "Bob <bob@example.com>".
const ADDRESS = /(?<=\S)\s*<([^<>\s]+@[^<>\s]+)>\s*$/;
/** A name as it reads, without that address: "Bob <bob@example.com>" is Bob. */
const plainName = name => unescapeHtml(name).replace(ADDRESS, '');

/** "Bob Smith", "bob smith " and "@Bob_Smith" are one sender. Also used as the CSS key for a name. */
export const normaliseName = name => plainName(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Stable hue bucket for a sender name: FNV-1a over the normalised name, modulo the bucket count. */
export function hueOf(name) {
    let h = 0x811c9dc5;
    for (const ch of normaliseName(name)) {
        h ^= ch.codePointAt(0);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0) % HUES;
}

/** "@A, @B" -> ["@A", "@B"]. A `to` may name several people, for a group thread. */
const people = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);

/** The hue class and the CSS key for a sender. Only senders get them: an outgoing bubble stays the user's own colour. */
const senderMarks = name => name ? { cls: `eye-hue-${hueOf(name)}`, data: ` data-from="${escapeHtml(normaliseName(name))}"` } : { cls: '', data: '' };

/**
 * A live chat body is one `Name: message` per line. A line without a name is a system line.
 * A line by one of the user's own names is marked as theirs and keeps the user's colour.
 */
function chatRows(body, own = new Set()) {
    return body.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean).map((line) => {
        const m = line.match(CHAT_LINE);
        if (!m) return span('eye-line eye-sys', inlineMarks(line));
        const mine = own.has(normaliseName(m[1]));
        const { cls, data } = mine ? { cls: 'eye-own', data: '' } : senderMarks(m[1].trim());
        return `<span class="eye-line"><span class="eye-nick ${cls}"${data}>${escapeHtml(m[1].trim())}</span> `
            + `<span class="eye-said">${inlineMarks(m[2])}</span></span>`;
    }).join('');
}

/** The tags drawn as bubbles, which gather into a conversation's panel: a Dm and its kinds. */
const MESSAGE_TAGS = new Set(OBJECTS.filter(cls => cls === Dm || cls.prototype instanceof Dm).map(wordOf));

/** An app value that only says "the phone's own texts": app="sms". */
const isPhone = app => /^(?:sms|text|texts)$/i.test((app || '').trim());
/** The name of a group conversation, given on its <thread>. Models write the attribute several ways. */
const threadTitle = t => t.title || t.name || t.display_name || t['display-name'] || '';

/**
 * A message's tag and attributes. The app may be given once on the <thread>. An app of "sms" is read as
 * what it means: a phone text, which has no app, so <dm app="sms"> is an <sms>.
 * @returns {[string, Record<string, string>]}
 */
function readMessage(rawTag, rawAttrs, thread = {}) {
    const a = parseAttrs(rawAttrs);
    let tag = rawTag.toLowerCase();
    const [aliased, ...implied] = ALIAS[tag] ?? (styleTags().includes(tag) ? ['screen', tag] : []);
    if (aliased) tag = aliased;
    // On a surface, type= is read as class: it is the word some models reach for to say what a thing is.
    const cls = [...implied, a.class, OBJECT[tag]?.surface && a.type].filter(Boolean).join(' ');
    if (cls) a.class = cls;
    a.app ||= thread.app;
    if (isPhone(a.app)) {
        a.app = '';
        if (tag === 'dm') tag = 'sms';
    }
    return [tag, a];
}

/** A body of plain lines. `paint` reads HTML a model wrote, after Markdown, so code is already quoted. */
const bodyHtml = (raw, paint = html => html) => `<span class="eye-body">${lines(paint(inlineMarks(raw.trim())))}</span>`;

// A tag in writing, with its attributes (">" allowed inside a quoted value) and what it holds.
const RUN = /<([a-z][\w-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\1>/gi;
// HTML whose content is text as written, where a tag is quoted rather than meant.
const VERBATIM = new Set(['code', 'pre', 'kbd', 'samp', 'script', 'style', 'textarea', 'xmp', 'plaintext']);
/** One line of writing apart from a body, such as a footnote or a footer, with tags in it: an HTML element is markup and stays inline, taking `color` as well, for a model that
 *  writes <span color="red">. Any other tag is a run of the writing on a line of its own, never labelled, which
 *  may take color, style, class and align. <title> is read as writing: in a message it could only be hidden, and
 *  <header> and <footer> as printed lines, as <signature> is a signature: lines made apart from the writing. */
function runsIn(raw) {
    return raw.replace(RUN, (whole, name, rawAttrs, inside) => {
        const a = parseAttrs(rawAttrs);
        const colour = safeColour(a.color ?? a.colour ?? '');
        const lower = name.toLowerCase();
        const line = LINES[lower];
        if (HTML_ELEMENTS.has(lower) && lower !== 'title' && !line) {
            return VERBATIM.has(lower) ? whole : `${htmlColours(`<${name}${rawAttrs}>`)}${runsIn(inside)}</${name}>`;
        }
        // A callout is a box in the writing, as on paper that holds structure.
        const callout = { name: lower, words: name, attrs: a };
        if (calloutOf(callout)) return `\u0002${calloutHead(callout)}<span class="eye-callout-text">${runsIn(inside.trim())}</span></span>\u0003`;
        const align = safeAlign(a.align ?? a['text-align']);
        // A named style first, so the run's own colour and alignment come after it, then its own style.
        const run = withStyle(`<span class="${['eye-run', line && `eye-${line}`, ...builtIns(a)].filter(Boolean).join(' ')}">`, namedCss(a), colour && `color:${colour}`, align && `text-align:${align}`, a.style);
        return `\u0002${run}${runsIn(inside.trim())}</span>\u0003`;
    });
}
// A run is a line of its own, so the line break written before or after it is the run's own, not an extra one.
// A blank line before one is kept as a gap, since a browser draws no break before a line of its own.
/** A line of writing apart from the body, such as a footnote or a footer: its runs, its HTML, its marks. */
const proseHtml = raw => lines(inlineMarks(runsIn(raw.trim()))).replace(/[\u0002\u0003]/g, '');

/* ---- The foot of a page: footnotes, then the footer, then the folio, drawn there wherever they were written. ---- */
const ATTRS = '((?:[^>"\']|"[^"]*"|\'[^\']*\')*)';
const FOOTNOTE = `<footnote\\b${ATTRS}>([\\s\\S]*?)</footnote>`;
const MD_NOTE = /^[ \t]*\[\^([^\]\s]+)\]:[ \t]*(.*)\r?\n?/gm;
const FOOTER = new RegExp(`<footer\\b${ATTRS}>([^<]*)</footer>`, 'gi');
// A footnote that brings its own mark, as one written at the foot does: "* Some say 1823.", "2. Ibid."
const OWN_MARK = /^\s*(?:\*+|[†‡§¶‖#]+|\[\d+\]|\(\d+\)|\d+[.):]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/;
// Placeholders in the body while it is drawn: where a numbered note's mark goes, and where something was taken out.
const MARK = n => String.fromCharCode(0xE100 + n);
const GONE = '\uE0FF';
/** A page number, as an attribute of a page or a book, under the names a model may give it. */
const FOLIO_KEYS = ['number', 'num', 'page', 'pg'];
const folioOf = a => FOLIO_KEYS.map(key => a[key]?.trim()).find(Boolean) ?? '';

/**
 * Takes out of a surface's body what goes at its foot: footnotes, as <footnote> or Markdown's [^1] with its
 * [^1]: line, and a <footer> of plain text. A page number is the page's attribute, never a tag: it is not part of
 * what is written on the page. A footnote written where it applies leaves a mark there,
 * numbered in order; one that brings its own mark, or is never referred to, is set at the foot as written.
 * @returns {{text: string, foot: string, marks: (html: string) => string}} The body without them, the foot, and
 *  what puts the marks into the drawn body.
 */
function takeFoot(raw, folio = '') {
    const notes = [];
    const footers = [];
    let count = 0;
    const note = (mark, text) => notes.push(span('eye-footnote', `${mark ? `<sup class="eye-fn-mark">${escapeHtml(mark)}</sup> ` : ''}${proseHtml(text)}`));
    const numbered = text => (note(String(++count), text), MARK(count));
    const defs = new Map();
    const given = new Map();
    let text = raw.replace(MD_NOTE, (_, key, line) => (defs.set(key, line), ''))
        .replace(new RegExp(`${FOOTNOTE}|\\[\\^([^\\]\\s]+)\\]`, 'gi'), (whole, rawAttrs, inside, key) => {
            if (key !== undefined) {
                if (!defs.has(key)) return whole;
                if (!given.has(key)) given.set(key, numbered(defs.get(key)));
                return given.get(key);
            }
            const a = parseAttrs(rawAttrs);
            const written = inside.match(OWN_MARK)?.[0] ?? '';
            const mark = a.n ?? a.id ?? a.mark ?? written.trim().replace(/^[[(]|[.):\]]$/g, '');
            if (!mark) return numbered(inside);
            // The mark is set as a mark, so "* Smudged." is not read as a list.
            note(mark, inside.slice(written.length));
            return GONE;
        })
        .replace(FOOTER, whole => (footers.push(proseHtml(whole)), GONE));
    for (const [key, line] of defs) if (!given.has(key)) note(key, line);
    text = text.replace(/^[ \t]*\uE0FF[ \t]*\r?\n?/gm, '').replaceAll(GONE, '');
    const foot = span('eye-foot', span('eye-footnotes', notes.join('')) + footers.join('') + span('eye-folio', escapeHtml(folio)));
    const marks = html => html.replace(/[\uE101-\uE1FF]/g, c => `<sup class="eye-fn-ref">${c.charCodeAt(0) - 0xE100}</sup>`);
    return { text, foot, marks };
}

const noteHtml = raw => span('eye-note', lines(inlineMarks(raw.trim())));

// The name an account shows beside its handle. Models write the attribute several ways.
const displayName = a => a.display_name || a['display-name'] || a.displayname || '';

/**
 * Who wrote a message and how it is labelled. Both sides are labelled the same way, by the writer:
 * the sender, or the user's own handle or persona name. A received message addressed to a third
 * person keeps its "A → B".
 *
 * An account has a handle (`from`) and may have a display name. The label shows the display name with
 * the handle beside it; colour and grouping always go by the handle. A display name is given once:
 * `names` carries it to later messages from the same handle in the same chat message.
 * @param {Map<string, string>} names Display name by normalised handle.
 */
function writer(a, own, userName, names) {
    const outgoing = a.from ? own.has(normaliseName(a.from)) : !!a.to;
    const toUser = people(a.to).some(n => own.has(normaliseName(n)));
    const thirdParty = !outgoing && a.to && !toUser ? ` → ${people(a.to).join(', ')}` : '';

    const key = normaliseName(a.from || '');
    if (key && displayName(a)) names.set(key, displayName(a));
    const display = displayName(a) || names.get(key) || '';
    const base = (outgoing ? a.from || userName : a.from || '') + thirdParty;
    const label = display
        ? span('eye-who', escapeHtml(display)) + span('eye-handle', a.from ? escapeHtml(base) : '')
        : span('eye-who', escapeHtml(base));
    return {
        outgoing,
        display,
        who: outgoing ? 'out' : `in|${key}`,
        sender: senderMarks(outgoing ? '' : a.from || ''),
        head: span('eye-head', label + span('eye-time', escapeHtml(a.time || ''))),
    };
}

/** One text or app message as a bubble. A bubble whose writer is the same as the one before it is named once. */
function bubble(tag, a, rawBody, w, prevWho) {
    const classes = ['eye', `eye-${tag}`, w.outgoing ? 'eye-out' : 'eye-in', w.sender.cls, prevWho === w.who && !a.time && 'eye-same'];
    return `${messageOpen(`<span class="${classes.filter(Boolean).join(' ')}"${w.sender.data}>`, OBJECT[tag], a)}${w.head}${bodyHtml(rawBody)}</span>`;
}

/**
 * The start of a conversation panel. Its top line names the app, the group when the conversation has a
 * name and, on a conversation the user opens, who it is to.
 */
function panelOpen(tag, app, to, title = '') {
    const line = span('eye-app', escapeHtml(app)) + span('eye-group', escapeHtml(title))
        + span('eye-to', to ? `To ${escapeHtml(people(to).join(', '))}` : '');
    const classes = ['eye-convo', `eye-convo-${tag}`, app && `eye-app-${normaliseName(app)}`];
    return `<div class="${classes.filter(Boolean).join(' ')}">${span('eye-thread', line)}`;
}

/** Who an email is from and to: a badge with the sender's initial, the name, the address, the To line and the time. */
function emailHead(a, w, userName) {
    const raw = a.from || (w.outgoing ? userName : '');
    const name = w.display || plainName(raw);
    const address = unescapeHtml(raw).match(ADDRESS)?.[1] ?? (w.display ? raw : '');
    const initial = name.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase();
    const badge = initial ? `<span class="eye-badge" aria-hidden="true">${escapeHtml(initial)}</span>` : '';
    // The time comes first so that it floats beside the name, and the lines under it keep the full width.
    const names = span('eye-time', escapeHtml(a.time || '')) + span('eye-who', escapeHtml(name)) + span('eye-handle', escapeHtml(address))
        + span('eye-to', a.to ? `To ${escapeHtml(people(a.to).map(plainName).join(', '))}` : '');
    return span('eye-head', badge + span('eye-names', names));
}

/** A subject without the RE and FWD in front. */
const withoutPrefixes = subject => subject.replace(/^(?:(?:re|fwd?)\s*:\s*)+/i, '');

/** The subject, with a leading RE or FWD in a pill. One is taken: "FWD: Re: Lease" keeps its "Re:". */
function emailSubject(subject) {
    const [, prefix, rest] = subject.match(/^(re|fwd?)\s*:\s*(\S.*)$/i) ?? ['', '', subject];
    return span('eye-re', prefix.toUpperCase()) + escapeHtml(rest);
}

// What a file is, for its icon: by its extension, or by a Font Awesome name a model gives as `icon`.
const FILE_KIND = Object.fromEntries(Object.entries({
    pdf: 'pdf', word: 'doc docx odt rtf pages', excel: 'xls xlsx ods numbers', csv: 'csv tsv', powerpoint: 'ppt pptx odp key',
    image: 'png jpg jpeg gif webp svg heic bmp tif tiff', zipper: 'zip rar 7z tar gz tgz', audio: 'mp3 wav m4a ogg flac aac',
    video: 'mp4 mov avi mkv webm', code: 'js ts py html css json xml c cpp h java rb go rs sh', lines: 'txt md log',
}).flatMap(([kind, exts]) => exts.split(' ').map(ext => [ext, kind])));
const ICON_KIND = new Set([...Object.values(FILE_KIND), 'file', 'paperclip']);
const fileKind = (name, icon = '') => {
    const named = icon.toLowerCase().match(/^fa-(?:file-)?([\w-]+)$/)?.[1];
    return ICON_KIND.has(named) ? named : FILE_KIND[name.toLowerCase().match(/\.(\w+)$/)?.[1]] ?? '';
};
// A file on an email: <attachment filename="plan.pdf"/>, or the name between the tags.
const ATTACHMENT = /<attachment\b((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>(?:([^<]*)<\/attachment>)?/gi;

/** An email's paragraphs, with a closing line such as "— Frank" apart from them, and its attachments: the
 *  <attachment> tags in it, and the older `attachments` attribute, a list with commas between. */
function emailBody(raw, attachments = '') {
    const found = people(attachments).map(name => [name, '']);
    raw = raw.replace(ATTACHMENT, (_, rawAttrs, inside = '') => {
        const a = parseAttrs(rawAttrs);
        const name = (a.filename || a.name || a.file || inside).trim();
        if (name) found.push([name, a.icon ?? '']);
        return '';
    }).replace(/<\/?attachments\b[^>]*>/gi, '');
    const text = inlineMarks(raw.trim());
    const [, main, signoff] = text.match(/^([\s\S]*\S)\s*\n[ \t]*((?:[—–]|--).{1,60})$/) ?? ['', text, ''];
    // SillyTavern squashes a blank line made of <br>s, so each paragraph is a block of its own.
    const paragraphs = main.split(/\r?\n(?:[ \t]*\r?\n)+/).map(p => span('eye-par', lines(p))).join('');
    const files = found.map(([name, icon]) => span(['eye-file', fileKind(name, icon) && `eye-file-${fileKind(name, icon)}`].filter(Boolean).join(' '), escapeHtml(name))).join('');
    return span('eye-body', paragraphs + span('eye-par eye-signoff', signoff)) + span('eye-files', files);
}

/** The start of an object's container. A surface (a screen, a document, a sign) may paint itself with `color`
 *  and `bg`, take built-in looks and saved styles by `class`, and override anything with `style`. */
/**
 * Its own face, label face and accent, which come before its class's and a way of writing's. A board's accent is
 * its frame, so the accent is set as the class's variable too.
 */
function ownVars(cls, a) {
    const labelFace = cleanName(a['label-font']);
    const accent = cls.colour(a.accent);
    return [...faceVars(a.font, wordOf(objectOf(cls)), 'element'), labelFace && `--element-label-font:"${labelFace}", sans-serif`,
        accent && `--element-accent:${accent};--eye-accent:${accent}`];
}

/**
 * What a bubble or a live chat takes from its tag, as an object does: its effects and a way of writing by
 * class, its own face, label face and accent, then named styles and its own style. Accepted, not taught.
 */
const THEME_LOOKS = new Set(['eye-x-hud', 'eye-x-dashboard', 'eye-x-terminal']);
function messageOpen(open, cls, a) {
    const maker = makerOf(classNames(a));
    // A theme is a whole screen's look, so it is drawn only on a screen.
    const classes = [...builtIns(a).filter(name => !THEME_LOOKS.has(name)), maker && `eye-${maker}`].filter(Boolean);
    const opened = classes.length ? open.replace(/class="([^"]*)"/, (_, names) => `class="${names} ${classes.join(' ')}"`) : open;
    return withStyle(opened, namedCss(a), ...ownVars(cls, a), a.style);
}

// A named style's colour, background and face on an object box, as the variables the drawing reads, so the
// object's own color=, bg= and font= come after them. On a screen color= is the accent, so its text colour stays a
// colour; a background that is no colour, such as an image, stays a background. In a style that sets --element-font
// itself, font-family is the box's own face, for its title and plain lines, unless the tag has a font= to beat both.
const NAMED_AS = { color: '--element-paint', background: '--element-ground', 'background-color': '--element-ground', 'font-family': '--element-font' };
const asVariables = (css, cls, font) => css.replace(/(^|;)(\s*)(color|background-color|background|font-family)(\s*):([^;]*)/gi, (whole, start, space, property, gap, value) => {
    const key = property.toLowerCase();
    // !important would beat the tag's own; the variable is drawn below it, so it is dropped.
    const plain = value.replace(/!\s*important/i, '').trim();
    if (key === 'font-family' && !font && cssValue(css, '--element-font')) return whole;
    if (key === 'font-family') return /^(inherit|initial|unset|revert|revert-layer)$/i.test(plain) ? whole : `${start}${space}${NAMED_AS[key]}${gap}:${plain}`;
    if ((key === 'color' && cls === Screen) || !exactColour(plain)) return whole;
    return `${start}${space}${NAMED_AS[key]}${gap}:${plain}`;
});

function boxOpen(cls, a, w, themed) {
    const { surface } = cls;
    const maker = surface && makerOf(classNames(a));
    // Every kind it names is a style on it, and so is the written look of any of them.
    const kinds = [cls, ...classNames(a).map(word => KIND[word]).filter(Boolean)];
    const written = kinds.some(writtenOf);
    const classes = ['eye', `eye-${wordOf(objectOf(cls))}`, surface && 'eye-surface', w.outgoing ? 'eye-out' : 'eye-in', w.sender.cls,
        a.app && `eye-app-${normaliseName(a.app)}`, ...(surface ? builtIns(a) : []),
        // Every kind it names, and the kinds above each, is a style, as every class on an element is in CSS: a
        // receipt's narrow roll, a parchment's age. Only what it is drawn as is one class.
        ...new Set(kinds.flatMap(kindChain).map(word => `eye-k-${word}`)),
        maker && `eye-${maker}`, written && 'eye-written',
    ];
    // On a surface the two colours are a vocabulary of their own: --element-paint is the colour it is built from
    // (a screen's display, a document's ink, a sign's lettering) and --element-ground what it sits on (the
    // display's ground, the paper, the board). Both paint the box itself, so they are taken as given rather
    // than mixed towards the reader's text colour. A screen sits on the reader's theme, so its names are the
    // tuned ones; paper and boards have colours of their own, so theirs are the names exactly as CSS has them.
    const colour = value => cls.colour(value);
    const accent = themed && colour(a.color ?? a.colour);
    const ground = surface && colour(a.bg ?? a.background);
    const align = surface && safeAlign(a.align ?? a['text-align']);
    // Writing is aligned whole, as text-align aligns all an element holds; on a form, only its title is.
    const writing = written;
    return withStyle(`<div class="${classes.filter(Boolean).join(' ')}"${w.sender.data}>`, themed && surface && namedCss(a, css => asVariables(css, objectOf(cls), a.font)),
        accent && `--element-accent:${accent}`,
        surface && accent && `--element-paint:${accent}`, ground && `--element-ground:${ground}`,
        ...ownVars(cls, a),
        // A subtitle is set as the title is.
        // A title is one line, which justify would leave where it was: it keeps its own place.
        align && align !== 'justify' && `--title-align:${align}`, writing && align && `text-align:${align}`,
        themed && a.style);
}

const subjectOf = a => a.subject || a.title || '';
/** What an email is about, without the RE and FWD in front: how a reply is told from an email on something else. */
const topicOf = a => withoutPrefixes(subjectOf(a)).toLowerCase();

/**
 * Emails that follow each other, as one card; one alone is a card by itself. An email repeats no subject the
 * card already shows. `group` is the title of the thread they are in.
 * @param {{a: Record<string, string>, w: ReturnType<typeof writer>, rawBody: string}[]} emails
 */
function emailsHtml(emails, userName, group = '') {
    let topic = '';
    const boxes = emails.map(({ a, w, rawBody }, i) => {
        const top = i || withoutPrefixes(group).toLowerCase() === topicOf(a) ? '' : span('eye-thread', span('eye-group', escapeHtml(group)));
        const repeats = i > 0 && (!topicOf(a) || topicOf(a) === topic);
        topic = topicOf(a) || topic;
        const title = repeats ? '' : span('eye-title', emailSubject(subjectOf(a)));
        return `${boxOpen(Email, a, w, true)}${top}${title}${emailHead(a, w, userName)}${emailBody(rawBody, a.attachments ?? a.attachment)}</div>`;
    }).join('');
    return `\n\n${emails.length > 1 ? `<div class="eye-mails">${boxes}</div>` : boxes}\n\n`;
}

/** Anything else that is not a text or an app message, drawn as its class draws it. */
const objectHtml = (tag, a, rawBody, w, own, group = '') => classOf(tag, a).draw(a, rawBody, w, own, group);

/**
 * A <book> of <page>s: one object, its pages side by side two to a row where there is room, the first on the
 * left, except page 1, which opens on the right as a book does. Each page is the book's paper, with the book's
 * title as its running head unless it has its own, and is numbered on from the page before, from 1 if the first
 * has no number. Text between pages is a note, as in a thread.
 */
const PAGE = /<page\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/page>/gi;
function bookHtml(a, rawBody, w, own) {
    // A <title> before the pages is the book's, its running head.
    const given = !subjectOf(a) && titleFirst(rawBody);
    if (given) ({ body: rawBody } = given), a = { ...a, title: given.text };
    const parts = [];
    let last = 0;
    let next = '1';
    const note = text => { if (text.trim()) parts.push(noteHtml(text)); };
    for (const m of rawBody.matchAll(PAGE)) {
        note(rawBody.slice(last, m.index));
        const p = parseAttrs(m[1]);
        const number = folioOf(p) || (last ? next : folioOf(a) || next);
        if (!last && number === '1') parts.push('<span class="eye-book-blank"></span>');
        next = /^\d+$/.test(number) ? String(Number(number) + 1) : '';
        last = m.index + m[0].length;
        const page = { ...a, ...p, class: [...classNames(a).filter(word => word !== 'book'), 'page', p.class].filter(Boolean).join(' '),
            subject: '', title: p.subject || p.title || subjectOf(a), number };
        // Each is a page of this book, so the reader's values for Book reach it; a page holding no pages is a page.
        parts.push(Book.draw(page, m[2], w, own).trim());
    }
    note(rawBody.slice(last));
    return `\n\n<div class="eye-book">${parts.join('')}</div>\n\n`;
}

/**
 * A <thread>: the messages inside are one conversation, drawn on one panel. Text between them becomes a note
 * line. Emails that follow each other are one card, and any other object stands on its own; both end the panel.
 */
function threadPanel(rawAttrs, rawBody, own, userName, names) {
    const t = parseAttrs(rawAttrs);
    let out = '';
    let html = '';
    let first = null;
    let prevWho = null;
    let last = 0;
    let emails = [];
    let group = threadTitle(t); // on the first object; a panel always carries it
    const closeEmails = () => {
        if (!emails.length) return;
        out += emailsHtml(emails, userName, group);
        emails = [];
        group = '';
    };
    const note = (text) => { if (text.trim()) { closeEmails(); html += noteHtml(text); prevWho = null; } };
    const closePanel = (besideObject = !!out) => {
        if (!html) return;
        // Plain lines between emails, with no message among them, need no panel.
        if (!first && besideObject) {
            out += `\n\n<div>${html}</div>\n\n`;
            html = '';
            return;
        }
        group = '';
        const app = isPhone(t.app) ? '' : t.app || first?.a.app || '';
        out += `\n\n${panelOpen(first?.tag ?? (app ? 'dm' : 'sms'), app, first?.outgoing ? first.a.to : '', threadTitle(t))}${html}</div>\n\n`;
        html = '';
        first = prevWho = null;
    };
    for (const m of tagsIn(rawBody)) {
        note(rawBody.slice(last, m.index));
        last = m.index + m[0].length;
        // The thread's app is its messages' app.
        const [tag, a] = readMessage(m[1], m[2], MESSAGE_TAGS.has(m[1].toLowerCase()) ? t : {});
        const w = writer(a, own, userName, names);
        if (!MESSAGE_TAGS.has(tag)) {
            closePanel(true);
            if (tag === 'email') {
                emails.push({ a, w, rawBody: m[3] });
                continue;
            }
            closeEmails();
            out += objectHtml(tag, a, m[3], w, own, group);
            group = '';
            continue;
        }
        closeEmails();
        first ??= { tag, a, outgoing: w.outgoing };
        html += bubble(tag, a, m[3], w, prevWho);
        prevWho = w.who;
    }
    note(rawBody.slice(last));
    closePanel();
    closeEmails();
    return out;
}

/**
 * Replaces every artifact tag in a message with a styled container.
 *
 * Texts and app messages are drawn as conversations, each on its own panel. A <thread> is one conversation.
 * Messages outside a <thread> are grouped by who is in them: one app and the people other than the user,
 * for as long as such messages follow each other. A message with different people starts a new panel.
 * Emails outside a <thread> that follow each other on one subject share a card.
 *
 * Each container is emitted on a single line with blank lines around it, so Markdown passes it through as
 * one block. Class names carry no `custom-` prefix: SillyTavern's sanitiser adds it.
 * @param {string} mes Message text.
 * @param {Set<string>} [own] The user's own names and screennames, normalised. A message from one of them is drawn as sent.
 * @param {string} [userName] The persona name: the label on a sent message that carries no screenname.
 */
export function renderArtifacts(mes, own = new Set(), userName = '') {
    if (!mes || !mes.includes('<')) return mes;
    let out = '';
    let last = 0;
    const names = new Map(); // display names given so far in this message, by handle
    let open = null; // the panel being filled with messages that stand outside a <thread>: { key, who }
    let emails = []; // emails outside a <thread> that go on one card
    const close = () => {
        if (open) out += '</div>\n\n';
        if (emails.length) out += emailsHtml(emails, userName);
        open = null;
        emails = [];
    };

    for (const match of tagsIn(mes)) {
        const [whole, rawTag, rawAttrs, rawBody] = match;
        const between = mes.slice(last, match.index);
        last = match.index + whole.length;

        if (rawTag.toLowerCase() === 'thread') {
            close();
            out += between + threadPanel(rawAttrs, rawBody, own, userName, names);
            continue;
        }

        const [tag, a] = readMessage(rawTag, rawAttrs);
        const app = a.app || '';
        const w = writer(a, own, userName, names);

        if (tag === 'email') {
            const joins = emails.length && topicOf(a) && topicOf(a) === topicOf(emails[0].a) && !between.trim();
            if (!joins) {
                close();
                out += between;
            }
            emails.push({ a, w, rawBody });
            continue;
        }
        if (!MESSAGE_TAGS.has(tag)) {
            close();
            out += between + objectHtml(tag, a, rawBody, w, own);
            continue;
        }

        const others = [a.from, ...people(a.to)].filter(Boolean).map(normaliseName).filter(n => !own.has(n));
        const key = `${tag}|${normaliseName(app)}|${[...new Set(others)].sort().join(',')}`;
        const joins = open && open.key === key && !between.trim();
        if (!joins) {
            close();
            out += `${between}\n\n${panelOpen(tag, app, w.outgoing ? a.to : '')}`;
        }
        out += bubble(tag, a, rawBody, w, joins ? open.who : null);
        open = { key, who: w.who };
    }
    close();
    return out + mes.slice(last);
}

/**
 * Lists who appears in a message's tags, for the colour picker. Only where a colour is drawn: on texts, app
 * messages, emails and live chats.
 * `kind` is "sender" for a `from` on a message tag and "chat" for a name in a live chat.
 * @returns {{name: string, kind: 'sender'|'chat'}[]}
 */
export function collectContacts(mes) {
    const found = [];
    if (!mes || !mes.includes('<')) return found;
    for (const [, rawTag, rawAttrs, rawBody] of tagsIn(mes)) {
        if (rawTag.toLowerCase() === 'thread') {
            found.push(...collectContacts(rawBody));
        } else if (rawTag.toLowerCase() === 'chat') {
            for (const line of rawBody.split(/\r?\n/)) {
                const m = line.trim().match(CHAT_LINE);
                if (m) found.push({ name: m[1].trim(), kind: 'chat' });
            }
        } else if (/^(?:sms|dm|email)$/i.test(rawTag)) {
            const from = parseAttrs(rawAttrs).from;
            if (from) found.push({ name: plainName(from), kind: 'sender' });
        }
    }
    return found;
}

// ---- Typed shorthand for the user's own messages ----

// A recipient is one to three words. It counts when it starts with a capital letter or "@", or when it is
// a name the chat already knows, so ordinary prose ("Text me when you land: ...") is left alone.
// A word of a name: letters, digits, a little punctuation, and emoji (with their joiners and variation selectors).
const WORD = String.raw`[\p{L}\p{N}\p{Extended_Pictographic}\u200D\uFE0F_.'’-]+`;
const RECIPIENT = String.raw`(@?${WORD}(?: (?!(?:on|via|as) )${WORD}){0,2})`;
const APP = String.raw`(?: (?:on|via) ((?!as )${WORD}(?: (?!as )${WORD})?))?`;
const AS = String.raw`(?: (?:as|from(?= @)) (@?${WORD}))?`;
// keyword, then everything up to the colon that ends the heading, then the message.
// The heading may hold one clock colon ("Bob 10:29PM:").
// With no heading at all ("email: thanks") the line answers the most recent conversation of its kind.
const TYPED_LINE = /^(text|sms|dm|e-?mail)(?: (?:to )?([^:\n]{1,80}?(?::\d{2}[^:\n]{0,4})?))?:[ \t]*(\S.*)$/gimu;
const HEAD_PLAIN = new RegExp(`^${RECIPIENT}$`, 'u');
// Only "dm" takes an app and a screenname, so "Text Bob on Monday: ..." stays prose.
const HEAD_DM = new RegExp(`^${RECIPIENT}${APP}${AS}$`, 'u');
const HEAD_TIME = /^(.*?\S)\s+(?:at\s+)?(\d{1,2}(?::\d{2})?(?:\s?[ap]\.?m\.?)?)$/i;
const appName = raw => raw ? raw.replace(/^\p{Ll}/u, c => c.toUpperCase()) : '';
const attr = s => s.trim().replace(/"/g, '\'');
/** The recipient as it should be written, or null when the line is prose. */
const recipient = (typed, canon) => canon(typed) ?? (/^(?:@|\p{Lu})/u.test(typed) ? typed : null);

/**
 * Reads a clock time and writes it one way: "10:29PM" and "22:29" are both "10:29 PM".
 * With no am or pm it is read as a 24-hour clock, so "9:13" is "9:13 AM" and "13:05" is "1:05 PM".
 * @returns {string|null} null when the text is not a clock time.
 */
export function clockTime(text) {
    const m = String(text ?? '').trim().match(/^(\d{1,2})(?::(\d{2}))?(?:\s?([ap])\.?m\.?)?$/i);
    if (!m || (!m[2] && !m[3])) return null;
    const hour = Number(m[1]);
    const minute = Number(m[2] ?? 0);
    if (hour > 23 || minute > 59) return null;
    const pm = m[3] && hour >= 1 && hour <= 12 ? m[3].toLowerCase() === 'p' : hour >= 12;
    return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`;
}

/** Writes a message tag from its parts. Empty parts are left out. */
function buildTag(kind, { from, to, app, subject, time }, body) {
    // "dm Bob on sms: ..." is a phone text.
    if (kind === 'dm' && isPhone(app)) [kind, app, from] = ['sms', '', ''];
    const attrs = [
        from && `from="${attr(from)}"`,
        `to="${attr(to)}"`,
        app && `app="${attr(app)}"`,
        subject && `subject="${attr(subject)}"`,
        time && `time="${attr(time)}"`,
    ].filter(Boolean).join(' ');
    return `<${kind} ${attrs}>${body.trim()}</${kind}>`;
}

/** The subject of a reply to an email: the same subject under one "Re:". */
const replySubject = prev => prev.subject ? `Re: ${withoutPrefixes(prev.subject)}` : '';

/**
 * Reads one typed line. Returns null when it is prose.
 * @returns {{kind: string, to: string, app: string, as: string, time: string, subject: string, body: string}|null}
 */
function readTypedLine(word, head = '', body, canon, last = {}) {
    const kind = /^(?:text|sms)$/i.test(word) ? 'sms' : /^dm$/i.test(word) ? 'dm' : 'email';
    // A clock time at the end of the heading: "Bob 10:29PM", "Bob at 22:29". Alone, it is a reply with a time.
    let time = '';
    const timed = head.match(HEAD_TIME);
    if (timed && clockTime(timed[2])) [head, time] = [timed[1], clockTime(timed[2])];
    else if (clockTime(head)) [head, time] = ['', clockTime(head)];

    let subject = '';
    if (kind === 'email') {
        const split = body.match(/^([^|\n]+?)[ \t]*\|[ \t]*(\S.*)$/);
        if (split) [subject, body] = [split[1], split[2]];
    }
    if (!head) {
        // A reply: to whoever the last conversation of this kind was with. The word must be lowercase, so
        // "Email: sent this morning." is prose, and with nothing to answer the line is left alone.
        const prev = word === word.toLowerCase() && last[kind];
        if (!prev?.to) return null;
        subject ||= replySubject(prev);
        return { kind, to: prev.to, app: prev.app || '', as: '', time, subject, body };
    }
    const m = head.trim().match(kind === 'dm' ? HEAD_DM : HEAD_PLAIN);
    // A bare number is neither a time nor part of a name ("text Bob 10: ..."), so such a line is left alone.
    const to = m && !/\s\d+$/.test(m[1]) && recipient(m[1], canon);
    if (!to) return null;
    return { kind, to, app: appName(m[2]), as: m[3] || '', time, subject, body };
}

/**
 * The conversations in a message's tags, in order: what a bare reply ("email: thanks") needs to answer one.
 * `to` is everyone in it but the user, or the group's name when the thread has one. A <thread> is one
 * conversation; so is a message outside one.
 * @param {string} mes Message text.
 * @param {Set<string>} [own] The user's own names and screennames, normalised.
 * @returns {{kind: string, to: string, app: string, subject: string}[]}
 */
export function conversationsIn(mes, own = new Set()) {
    const found = [];
    if (!mes || !mes.includes('<')) return found;
    const REPLYABLE = new Set(['sms', 'dm', 'email']);
    // The other side of one message: its sender, or on the user's own message, who it was to.
    const others = a => (a.from && !own.has(normaliseName(a.from)) ? [a.from] : people(a.to)).filter(n => !own.has(normaliseName(n)));
    const add = (kind, names, app, subject) => {
        const unique = names.filter((n, i) => names.findIndex(x => normaliseName(x) === normaliseName(n)) === i);
        if (unique.length) found.push({ kind, to: unique.join(', '), app: app || '', subject: subject || '' });
    };
    for (const [, rawTag, rawAttrs, rawBody] of tagsIn(mes)) {
        if (rawTag.toLowerCase() === 'thread') {
            const t = parseAttrs(rawAttrs);
            const all = [...tagsIn(rawBody)].map(m => readMessage(m[1], m[2], MESSAGE_TAGS.has(m[1].toLowerCase()) ? t : {}));
            // An email in a thread is answered to its sender, like any other.
            for (const [tag, a] of all) if (tag === 'email') add(tag, others(a), a.app, a.subject);
            const inside = all.filter(([tag]) => MESSAGE_TAGS.has(tag));
            if (!inside.length) continue;
            // A group that has a name is answered by that name.
            const to = threadTitle(t) ? [threadTitle(t)] : inside.flatMap(([, a]) => others(a));
            add(inside[0][0], to, inside.find(([, a]) => a.app)?.[1].app);
            continue;
        }
        const [tag, a] = readMessage(rawTag, rawAttrs);
        if (REPLYABLE.has(tag)) add(tag, others(a), a.app, a.subject);
    }
    return found;
}

/**
 * Turns the typed shorthand in a user message into tags.
 * The line starts with "text" (or "sms"), "dm" or "email", then the recipient, then a colon.
 * A clock time may follow the recipient. Only "dm" takes "on App" (or "via App") and "as @screenname" (or "from @screenname").
 *   text Bob: running late                             -> <sms to="Bob">running late</sms>
 *   text bob: running late                             -> the same, once Bob is a name in the chat's messages
 *   text Bob 10:29PM: hey                              -> <sms to="Bob" time="10:29 PM">hey</sms>
 *   text Bob 22:29: hey                                -> the same
 *   dm Dave on Chatter: 2pm works                     -> <dm to="Dave" app="Chatter">2pm works</dm>
 *   dm Dave on Chatter as @alice: 2pm works    -> <dm from="@alice" to="Dave" app="Chatter">2pm works</dm>
 *   email Frank: Invoice | see attached                 -> <email to="Frank" subject="Invoice">see attached</email>
 *   email: thanks                                       -> a reply to the last email: <email to="Frank" subject="Re: Invoice">thanks</email>
 * A line that is already a tag does not match, so running this twice changes nothing.
 * @param {string} mes Message text.
 * @param {Record<string, string>} [handles] The user's screenname per app, keyed by the app's normalised name.
 *   Used when a line names an app but no "as".
 * @param {(name: string) => string|null} [canon] Returns a known name as the chat writes it, or null.
 * @param {{channels?: string[], userName?: string, last?: object}} [info] What the chat holds so far: its live
 *   chats, the persona name, and `last`, the most recent conversation of each kind (see `conversationsIn`).
 */
export function expandShorthand(mes, handles = {}, canon = () => null, info = {}) {
    if (!mes) return mes;
    // A line with a recipient becomes what a bare line after it in the same message answers.
    const last = { ...info.last };
    const expand = text => text.replace(TYPED_LINE, (line, word, head, body) => {
        const read = readTypedLine(word, head, body, canon, last);
        if (!read) return line;
        last[read.kind] = read;
        const from = read.kind === 'dm' ? read.as || (read.app && handles[normaliseName(read.app)]) || '' : '';
        return buildTag(read.kind, { ...read, from }, read.body);
    }).replace(TYPED_CHAT, (line, word, head, body) => {
        const read = readTypedChat(word, head, info, canon);
        return read ? chatTag(read, body, handles, info) : line;
    });
    // A line inside a tag that is already there belongs to that message, so only the text between tags is read.
    let out = '';
    let at = 0;
    for (const match of tagsIn(mes)) {
        out += expand(mes.slice(at, match.index)) + match[0];
        at = match.index + match[0].length;
    }
    return wrapThreads(mergeChatBlocks(out + expand(mes.slice(at))));
}

/**
 * The screennames the user typed with "as" in a message, before it is expanded. Only these are remembered:
 * a tag the user pasted or quoted teaches nothing, so a contact can never be mistaken for the user.
 * @returns {{app: string, handle: string}[]} `app` is the normalised app name, or "" when no app was named.
 */
export function typedHandles(mes, canon = () => null, info = {}) {
    const found = [];
    if (!mes) return found;
    for (const [, word, head, body] of mes.matchAll(TYPED_LINE)) {
        const read = readTypedLine(word, head, body, canon);
        if (read?.as) found.push({ app: normaliseName(read.app), handle: read.as });
    }
    for (const [, word, head] of mes.matchAll(TYPED_CHAT)) {
        const read = readTypedChat(word, head, info, canon);
        if (read?.as) found.push({ app: channelKey(read.title || read.channel), handle: read.as });
    }
    return found;
}

// ---- Posting in a live chat ----

// "chat: hi", "chat as Ace: hi", "chat Guild Hall: hi", "chat Guild Hall as Ace: hi"
// A kind of game channel can also stand first, without "chat": "party: hi", "whisper Bob: hey".
// The first word must be lowercase. A sentence starts with a capital, so "Party: four of us." is prose.
const TYPED_CHAT = /^(chat|party|guild|yell|reply|whisper)(?: ([^:\n]{1,80}?))?:[ \t]*(\S.*)$/gm;

/**
 * Reads the heading of a typed chat line. Returns null when the line is prose.
 * @param {string} word The line's first word: "chat", or a kind of game channel.
 * @param {string} [head] What stands between that word and the colon.
 */
function readTypedChat(word, head, info, canon) {
    const viaChat = word === 'chat';
    const read = readChatHead(viaChat ? head ?? '' : `${word} ${head ?? ''}`, info);
    if (!read) return null;
    if (read.channel === 'whisper') {
        // Who it is to follows the rule for any recipient, so "whisper it softly: ..." stays prose.
        read.to = recipient(read.to, canon);
        if (!read.to) return null;
    }
    // A line that opens with a kind must be about that kind, or a chat really called that:
    // "Party of five: we set out" is prose.
    if (!viaChat && !read.channel && !(info.channels ?? []).includes(read.title)) return null;
    return read;
}

/** The name a chat name is remembered under, per channel. It shares the store of app handles, marked with "#". */
export const channelKey = title => `#${normaliseName(title)}`;
/** The key for the chat name last used in any channel. */
export const ANY_CHANNEL = '#';

/** The titles of the live chats in a message, in order. */
export function channelsIn(mes) {
    const found = [];
    if (!mes || !mes.includes('<')) return found;
    for (const [, rawTag, rawAttrs] of tagsIn(mes)) {
        const title = rawTag.toLowerCase() === 'chat' && parseAttrs(rawAttrs).title;
        if (title) found.push(title);
    }
    return found;
}

/**
 * Works out which chat a line is for. With no channel named it is the chat most recently seen, which is
 * the usual case: answering in a chat that is already open. A channel that is named must be one already
 * in the chat, a kind of game channel ("party", "guild", "yell", "reply", "whisper to Bob"), or start with a
 * capital letter or "#", so that prose ("Chat with Bob: went fine") is left alone. "in" before it is allowed.
 * @param {string} head What stands between "chat" and the colon.
 * @param {{channels?: string[]}} info The chat titles seen so far, oldest first.
 * @param {boolean} [strict] False for a command, where the channel is given on purpose and taken as it is.
 * @returns {{title?: string, channel?: string, to?: string, as: string}|null} Either a title, or a kind of channel.
 */
function readChatHead(head, info, strict = true) {
    const titles = info.channels ?? [];
    const known = name => titles.findLast(title => normaliseName(title) === normaliseName(name));
    let channel = (head ?? '').trim();
    let as = '';
    if (!known(channel)) {
        const m = channel.match(/^(?:(.*) )?as (\S(?:.*\S)?)$/i);
        if (m) [channel, as] = [(m[1] ?? '').trim(), m[2]];
    }
    channel = channel.replace(/^in /i, '');
    if (!known(channel)) {
        // A kind of game channel, as the /p, /g, /y, /w and /r commands write: "party", "whisper to Bob".
        const game = channel.match(/^(party|guild|yell|reply)$|^whisper(?: to)? (\S(?:.*\S)?)$/i);
        if (game) return { channel: (game[1] ?? 'whisper').toLowerCase(), to: game[2] ?? '', as };
    }
    const title = !channel ? titles.at(-1)
        : known(channel) ?? (!strict || /^(?:#|\p{Lu})/u.test(channel) ? channel : null);
    return title ? { title, as } : null;
}

/**
 * The tag for one line the user posts in a live chat, under the name they use there.
 * A chat is named by its `title` when that is known. A game's chat command knows only the kind of
 * channel, so it writes `channel` (and `to` for a whisper) and claims no title.
 */
function chatTag({ title, channel, to, as }, message, handles, info) {
    const name = as || handles[channelKey(title || channel)] || handles[ANY_CHANNEL] || info.userName || 'Me';
    const attrs = title ? `title="${attr(title)}"` : [`channel="${attr(channel)}"`, to && `to="${attr(to)}"`].filter(Boolean).join(' ');
    return `<chat ${attrs}>${name}: ${message.trim()}</chat>`;
}

/** Lines posted one after another in the same chat become one block. */
export function mergeChatBlocks(text) {
    let out = '';
    let last = 0;
    let open = '';   // the opening tag of the chat block most recently seen
    let closed = -1; // where that block's </chat> ended, in `out`
    for (const m of text.matchAll(/<chat\b(?:[^>"']|"[^"]*"|'[^']*')*>|<\/chat>/gi)) {
        const before = text.slice(last, m.index);
        last = m.index + m[0].length;
        if (m[0].startsWith('</')) { out += before + m[0]; closed = out.length; continue; }
        if (m[0] === open && closed === out.length && before === '\n') {
            out = out.slice(0, closed - '</chat>'.length) + '\n'; // drop the close and this open
        } else {
            out += before + m[0];
        }
        open = m[0];
    }
    return out + text.slice(last);
}

/**
 * Texts or app messages from the same writer to the same people, one line after another, are put in one
 * <thread>: a double text is one conversation, written the way the model is told a conversation is written.
 * A message alone is left as it is, and so is anything already in a <thread>.
 */
export function wrapThreads(text) {
    let out = '';
    let at = 0;
    let run = null; // the messages being gathered: { key, start, count }; `start` is where the first begins in `out`
    const close = () => {
        if (run?.count > 1) out = `${out.slice(0, run.start)}<thread>${out.slice(run.start)}</thread>`;
        run = null;
    };
    for (const m of tagsIn(text)) {
        const between = text.slice(at, m.index);
        at = m.index + m[0].length;
        const a = parseAttrs(m[2]);
        const tag = m[1].toLowerCase();
        const key = MESSAGE_TAGS.has(tag) ? [tag, a.from, a.to, a.app].map(x => normaliseName(x || '')).join('|') : null;
        if (!(run && key === run.key && between === '\n')) {
            close();
            if (key) run = { key, start: out.length + between.length, count: 0 };
        }
        if (run) run.count++;
        out += between + m[0];
    }
    close();
    return out + text.slice(at);
}

/** Every name a message's tags are from or to, as written. Used to recognise a recipient typed in lowercase. */
export function namesIn(mes) {
    const found = [];
    if (!mes || !mes.includes('<')) return found;
    for (const [, rawTag, rawAttrs, rawBody] of tagsIn(mes)) {
        if (rawTag.toLowerCase() === 'thread') { found.push(...namesIn(rawBody)); continue; }
        const a = parseAttrs(rawAttrs);
        found.push(...[a.from, ...people(a.to)].filter(Boolean));
    }
    return found;
}

// ---- Slash commands ----

/** Takes the first word, or the first quoted phrase, off the front of a string. */
function takeToken(text) {
    const m = text.match(/^\s*(?:"([^"]*)"|'([^']*)'|(\S+))\s*/);
    return m ? [m[1] ?? m[2] ?? m[3], text.slice(m[0].length)] : ['', text];
}

// Every command has an "eye-" name. Short names are aliases where SillyTavern has no command of that name;
// "chat" is left alone, since many of its own commands contain the word.
// The one-letter names are the chat commands of online games: party, guild, yell, whisper, reply.
const COMMAND_KINDS = {
    sms: 'sms', text: 'sms', dm: 'dm', email: 'email', chat: 'chat',
    party: 'party', guild: 'guild', yell: 'yell', whisper: 'whisper', reply: 'reply',
    p: 'party', g: 'guild', y: 'yell', w: 'whisper', r: 'reply',
};
const COMMAND_NAME = '(?:eye-(?:sms|text|dm|email|chat|party|guild|yell|whisper|reply)|sms|text|dm|email|[pgywr])';
const COMMAND_LINE = new RegExp(String.raw`\r?\n(?=\/${COMMAND_NAME}(?![\w-]))`, 'i');
/** A game's chat commands. Each knows only the kind of channel; the model knows which chat that is. */
const GAME_CHANNELS = new Set(['party', 'guild', 'yell', 'whisper', 'reply']);
const COMMAND_ARG = /^\s*(to|app|as|time|subject|title)=(?:"([^"]*)"|'([^']*)'|(\S+))\s*/i;

/**
 * SillyTavern ends a command only at a pipe, so when several commands are written one per line, the
 * later lines arrive as part of the first command's message. This splits them back out.
 * @param {'sms'|'dm'|'email'} kind The command SillyTavern ran.
 * @param {string} text Its message, which may hold further "/sms ...", "/dm ..." or "/email ..." lines.
 * @param {object} [named] Its named arguments.
 * @returns {{kind: string, text: string, named: object}[]} One entry per command, in order.
 */
export function splitCommands(kind, text, named = {}) {
    const [first, ...lines] = String(text ?? '').split(COMMAND_LINE);
    const commands = [{ kind, text: first, named }];
    for (const line of lines) {
        const [, name, after] = line.match(new RegExp(String.raw`^\/(${COMMAND_NAME})(?![\w-])([\s\S]*)$`, 'i'));
        const word = name.replace(/^eye-/i, '');
        const args = {};
        let rest = after;
        for (let m; (m = rest.match(COMMAND_ARG)); rest = rest.slice(m[0].length)) args[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
        commands.push({ kind: COMMAND_KINDS[word.toLowerCase()], text: rest, named: args });
    }
    return commands;
}

/**
 * Builds the tag for /sms, /dm and /email. Returns "" when something required is missing.
 *   /sms Bob I'm gonna be late                        -> <sms to="Bob">I'm gonna be late</sms>
 *   /sms "Carol Jones" see you at 9?                        -> <sms to="Carol Jones">see you at 9?</sms>
 *   /dm chatter @Dave_88,@Erin free tonight -> <dm to="@Dave_88, @Erin" app="Chatter">free tonight</dm>
 *   /dm as=@alice chatter @Dave_88 hi    -> <dm from="@alice" to="@Dave_88" app="Chatter">hi</dm>
 *   /email subject="Invoice" Frank see attached        -> <email to="Frank" subject="Invoice">see attached</email>
 *   /sms time=22:29 Bob hey                            -> <sms to="Bob" time="10:29 PM">hey</sms>
 *   /sms on my way                                     -> a reply to the last text: <sms to="Bob">on my way</sms>
 *   /eye-chat as=Ace anyone on tonight?             -> <chat title="(the open chat)">Ace: anyone on tonight?</chat>
 *   /p ready when you are                                -> <chat channel="party">Alice: ready when you are</chat>
 *   /w Bob hey                                         -> <chat channel="whisper" to="Bob">Alice: hey</chat>
 * @param {'sms'|'dm'|'email'} kind
 * @param {string} text Everything after the command and its named arguments.
 * @param {{to?: string, app?: string, as?: string, subject?: string, time?: string}} [named] Named arguments; `to` and `app` replace the leading words.
 *   A `time` that is a clock time is written one way (see clockTime); anything else is kept as given.
 * @param {Record<string, string>} [handles] The user's remembered screenname per app.
 * @param {(name: string) => string|null} [canon] Returns a known name as the chat writes it, or null.
 */
export function commandToTag(kind, text, named = {}, handles = {}, canon = () => null, info = {}) {
    if (kind === 'chat') {
        // /eye-chat [title=...] [as=...] message. With no title it is the chat most recently seen.
        const message = String(text ?? '').trim();
        const read = message && readChatHead(named.title ?? '', info, false);
        return read ? chatTag({ ...read, as: named.as || read.as }, message, handles, info) : '';
    }
    if (GAME_CHANNELS.has(kind)) {
        // /p, /g, /y message; /w Name message; /r message.
        let message = String(text ?? '');
        let to = '';
        if (kind === 'whisper') {
            [to, message] = takeToken(message.replace(/^\s*to\s+/i, ''));
            if (!to) return '';
            to = canon(to) ?? to;
        }
        return message.trim() ? chatTag({ channel: kind, to, as: named.as || '' }, message, handles, info) : '';
    }
    const whole = String(text ?? '');
    let rest = whole;
    let app = kind === 'dm' ? named.app || '' : '';
    if (kind === 'dm' && !app) [app, rest] = takeToken(rest);
    let to = named.to || '';
    const quoted = /^\s*(?:to\s+)?["']/i.test(rest);
    if (!to) [to, rest] = takeToken(rest.replace(/^\s*to\s+/i, ''));
    let subject = kind === 'email' ? named.subject || '' : '';

    // With no to=, the leading word is the recipient when it reads as one: quoted, or by the rule for a typed
    // line (a known name, a capital letter or "@"). When it does not and there is a conversation of this kind
    // to answer, the whole text is a reply to it: "/sms on my way".
    const prev = info.last?.[kind];
    const names = people(to);
    if (prev && !named.to && !quoted && !(names.length && names.every(n => recipient(n, canon)))) {
        [to, rest, app] = [prev.to, whole, named.app || prev.app];
        subject ||= replySubject(prev);
    } else {
        to = names.map(n => canon(n) ?? n).join(', ');
    }
    const body = rest.trim();
    if (!to || !body || (kind === 'dm' && !app)) return '';

    return buildTag(kind, {
        from: kind === 'dm' ? named.as || handles[normaliseName(app)] || '' : '',
        to,
        app: appName(app),
        subject,
        time: named.time ? clockTime(named.time) ?? named.time : '',
    }, body);
}

// ---- Colours for the picker ----

const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rgbToHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const luminance = rgb => rgb.map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

/** The automatic bubble colour for a name, as hex: the picker's starting value. Matches hsl(hue 32% 24%) in style.css. */
export function autoHex(name) {
    const h = hueOf(name) * (360 / HUES), s = 0.32, l = 0.24;
    const f = (n) => {
        const k = (n + h / 30) % 12;
        return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    return rgbToHex([f(0), f(8), f(4)]);
}

/** The live chat panel's background in style.css. A picked colour is lightened until a name reads on it. */
const CHAT_PANEL = [24, 24, 27];

/**
 * The CSS rule for one picked colour, for a name's key or several. The pick is the bubble background; the text colour on it is
 * black or white, whichever reads better; the name colour for the dark live chat panel is the pick,
 * lightened if it would be too dark to read there.
 */
const inkOn = rgb => contrast(rgb, [255, 255, 255]) >= contrast(rgb, [0, 0, 0]) ? '#ffffff' : '#000000';
const isHex = value => /^#[0-9a-f]{6}$/i.test(value ?? '');

export function overrideRule(keys, hex) {
    const rgb = hexToRgb(hex);
    const fg = inkOn(rgb);
    let nick = rgb;
    for (let i = 0; i < 20 && contrast(nick, CHAT_PANEL) < 4.5; i++) nick = nick.map(v => v + (255 - v) * 0.15);
    return `${fromSelector(keys)} { --element-bg: ${hex}; --element-fg: ${fg}; --element-name: ${fg}; --element-nick: ${rgbToHex(nick)}; }`;
}

const fromSelector = keys => [keys].flat().map(key => `.mes_text [data-from="${key.replace(/["\\]/g, '\\$&')}"]`).join(', ');

/**
 * The CSS rules for the picked colours, and for aliases: all of a person's names are drawn in the main
 * name's colour, picked or automatic.
 * @param {{colors: Record<string, string>, aliases: Record<string, string>}} store
 * @returns {string[]}
 */
export function pickRules({ colors, aliases }) {
    const people = new Map(Object.keys(colors).filter(key => !Object.hasOwn(aliases, key)).map(key => [key, []]));
    for (const [key, main] of Object.entries(aliases)) people.set(main, [...people.get(main) ?? [], key]);
    return [...people].map(([main, others]) => {
        if (/^#[0-9a-f]{6}$/i.test(colors[main] ?? '')) return overrideRule([main, ...others], colors[main]);
        return others.length ? `${fromSelector(others)} { --element-hue: ${hueOf(main) * (360 / HUES)}; }` : '';
    }).filter(Boolean);
}

/** The reader's own bubble in a picked colour, with black or white on it. Empty for the built-in blue. */
export function youRule(hex) {
    if (!isHex(hex)) return '';
    const fg = inkOn(hexToRgb(hex));
    return `:root { --eye-out-bg: ${hex}; --eye-out-fg: ${fg}; --eye-out-name: ${fg}; }`;
}

/** Callout levels, in the order the panel lists them, each colour a hue style.css mixes from. */
export const CALLOUTS = ['note', 'tip', 'important', 'warning', 'caution'];

// ---- The reader's values for each class ----

/** The objects whose drawing reads --eye-ink, --eye-paper and --eye-accent; screens and messages take the theme's. */
const COLOURED = new Set(['document', 'sign', 'chat']);
/** The objects drawn as bubbles, which have a corner radius and a tail. */
const BUBBLES = new Set(['sms', 'dm']);
/** Kinds whose drawing reads an accent: a board's frame. */
const ACCENTED = new Set(['chalkboard', 'whiteboard']);
/**
 * Classes whose colours are a theme's, read from :root as a screen's and a theme's always have been, by the
 * property the panel sets.
 */
const THEME = {
    screen: { color: 'screen-ink', accent: 'screen-accent' },
    hud: { color: 'hud-shell', bg: 'hud-base' },
    dashboard: { color: 'dashboard-shell', bg: 'dashboard-base', accent: 'dashboard-accent' },
    terminal: { color: 'terminal-shell', bg: 'terminal-base' },
};
/** The ways of writing, which have a face and nothing else, by the word a message names. */
export const WAYS = ['printed', 'typed', 'till', 'handwritten', 'cursive'];

/**
 * The class tree as the Styles panel lists it: Text, each object and its kinds under it, then the ways of
 * writing. Each row knows what its class's drawing reads, so the editor offers only that, and the selector that
 * finds one drawn.
 */
export const STYLE_ROWS = (() => {
    const rows = [{ key: 'text', label: 'Text', depth: 0, tag: '', uses: ['size'], selector: '.custom-eye' }];
    const add = (cls, depth) => {
        const tag = wordOf(objectOf(cls));
        const key = wordOf(cls);
        const coloured = COLOURED.has(tag);
        const theme = THEME[key];
        const uses = ['font', 'size',
            ...(theme ? Object.keys(theme) : coloured ? ['color', 'bg'] : []),
            ...(ACCENTED.has(key) ? ['accent'] : []),
            ...(tag === 'screen' && key !== 'terminal' ? ['labelFont'] : []),
            ...(cls === Document ? ['signature'] : []),
            ...(cls === Newspaper ? ['masthead'] : []),
            ...(BUBBLES.has(key) ? ['radius', 'tail'] : []),
            ...(cls.surface ? ['written', 'columns'] : [])];
        rows.push({ key, label: cls.name, depth, tag, words: [key, ...ownWords(cls)], kinds: kindChain(cls), uses, written: cls.written, columns: cls.columns,
            // What it sets itself, which a choice for a class above does not change.
            sets: ['written', 'columns'].filter(field => cls.surface && Object.hasOwn(cls, field)),
            parent: depth > 1 ? wordOf(parentOf(cls)) : 'text', selector: `.custom-eye-${tag}${kindChain(cls).map(word => `.custom-eye-k-${word}`).join('')}` });
        KIND_CLASSES.filter(kind => parentOf(kind) === cls).forEach(kind => add(kind, depth + 1));
    };
    [Document, Sign, Screen, Sms, Dm, Email, Chat].forEach(cls => add(cls, 1));
    for (const way of WAYS) {
        rows.push({ key: way, label: way[0].toUpperCase() + way.slice(1), depth: 1, way: true, uses: ['font'],
            selector: way === 'cursive' ? '.custom-eye-x-cursive' : `.custom-eye-surface.custom-eye-${MAKER[way]}` });
    }
    return rows;
})();

/** The generic family a face falls back to while it loads, by object. */
const GENERIC = { document: 'serif' };
/**
 * A face as variables of one tier (eye for a class, element for an instance): the face, then its line spacing
 * and size correction from the library, or the usual where the library does not know it. A hand or a cursive
 * is evened out; another face the library knows is not.
 */
function faceVars(name, tag, tier) {
    const face = cleanName(name);
    if (!face) return [];
    const library = libraryFace(face);
    const evened = library?.families.some(family => family === 'Handwriting' || family === 'Cursive');
    return [`--${tier}-font: "${face}", ${GENERIC[tag] ?? 'sans-serif'}`, `--${tier}-leading: ${library?.leading ?? 'initial'}`,
        `--${tier}-adjust: ${evened ? 0.5 : library ? 'none' : 'initial'}`];
}
/** The mixins with a face of their own, and the slot whose variables a reader's face for one sets. */
const MIXIN_FACE = { printed: 'printed', typed: 'typed', till: 'till', handwritten: 'hand', cursive: 'cursive', signature: 'signature', masthead: 'masthead' };
/** A bubble's corner radius a reader may give, in pixels. */
const isRadius = value => typeof value === 'number' && value >= 0 && value <= 40;
/** A size multiplier a reader may give: a half to three times. */
const isSize = value => Number.isFinite(Number(value)) && Number(value) >= 0.5 && Number(value) <= 3;

/**
 * The reader's values for each class, as CSS: the class tier. A class's rule has the same selector as its built-in
 * values in style.css and comes after them, so it beats them, and never a deeper class's: a reader's Document paper
 * does not repaint a receipt. A face brings its line spacing and, for a hand or a cursive, its size correction. A
 * mixin's face is a :root variable its drawing reads before the class's.
 * The whole order, weakest first: the class chain (built-in, then every chat, then this chat), mixins, named
 * styles, the tag's own attributes (--element-*), then its own style=.
 * Only known classes, cleaned names, hex colours and sizes in range: nothing typed can end a rule.
 * @param {Record<string, import('./store.js').Defaults>} defaults By class, kind or mixin word.
 */
export function classRules(defaults = {}) {
    const rules = [];
    const mixinFaces = {};
    const themed = [];
    for (const [key, values] of Object.entries(defaults ?? {})) {
        if (!values || typeof values !== 'object') continue;
        if (Object.hasOwn(MIXIN_FACE, key)) { if (values.font) mixinFaces[MIXIN_FACE[key]] = values.font; continue; }
        if (key === 'text') {
            if (isSize(values.size)) rules.unshift(`:where(.custom-eye) { --eye-size: ${Number(values.size)}; }`);
            continue;
        }
        const cls = Object.hasOwn(OBJECT, key) ? OBJECT[key] : KIND[key];
        if (!cls) continue;
        const tag = wordOf(objectOf(cls));
        // Each class in the chain is one more class in the selector, so a book beats a page.
        const selector = `.custom-eye-${tag}${kindChain(cls).map(word => `.custom-eye-k-${word}`).join('')}`;
        if (Object.hasOwn(THEME, key)) {
            for (const [property, name] of Object.entries(THEME[key])) if (isHex(values[property])) themed.push(`--eye-${name}: ${values[property]};`);
        }
        const labelFace = tag === 'screen' && cleanName(values.labelFont);
        const set = [
            ...faceVars(values.font, tag, 'eye').map(declaration => `${declaration};`),
            labelFace && `--eye-label-font: "${labelFace}", sans-serif;`,
            isSize(values.size) && `--eye-size: ${Number(values.size)};`,
            BUBBLES.has(tag) && isRadius(values.radius) && `--eye-radius: ${Number(values.radius)}px;`,
            BUBBLES.has(tag) && typeof values.tail === 'boolean' && `--eye-tail: ${values.tail ? 'min(4px, var(--eye-radius, 16px))' : 'var(--eye-radius, 16px)'};`,
            COLOURED.has(tag) && isHex(values.color) && `--eye-ink: ${values.color};`,
            COLOURED.has(tag) && isHex(values.bg) && `--eye-paper: ${values.bg};`,
            COLOURED.has(tag) && isHex(values.accent) && `--eye-accent: ${values.accent};`,
        ].filter(Boolean);
        if (set.length) rules.push(`${selector} { ${set.join(' ')} }`);
    }
    const faces = faceRules(mixinFaces);
    return [faces, themed.length && `:root { ${themed.join(' ')} }`, ...rules].filter(Boolean);
}

/** The reader's colour for each callout level, as the hue its drawing mixes from. Only known levels and hex. */
export const calloutRules = (callout = {}) => CALLOUTS.filter(level => isHex(callout?.[level]))
    .map(level => `.custom-eye-callout-${level} { --callout-hue: ${callout[level]}; }`);

// ---- App icons ----

/** The app of each conversation in a message that shows one, for the settings panel. */
export function appsIn(mes) {
    if (!mes?.includes('<')) return [];
    const found = [];
    for (const [, rawTag, rawAttrs, rawBody] of tagsIn(mes)) {
        const tag = rawTag.toLowerCase();
        if (tag !== 'thread' && !MESSAGE_TAGS.has(tag)) continue;
        const app = parseAttrs(rawAttrs).app || (tag === 'thread' ? appsIn(rawBody)[0] : '');
        if (app && !isPhone(app)) found.push(app);
    }
    return found;
}

/** An icon as typed: a Font Awesome name ("fa-camera", without any style class), or else its first character. */
export function readIcon(typed = '') {
    const fa = typed.match(/\bfa-(?!(?:solid|brands|regular)\b)[\w-]+/i);
    if (fa) return fa[0].toLowerCase();
    const [first] = new Intl.Segmenter().segment(typed.trim());
    return first?.segment ?? '';
}

/**
 * The CSS rule for one app's icon, which takes the place of the dot before the app's name.
 * @param {string} glyph The character to draw.
 * @param {boolean} [fa] Whether it is a Font Awesome glyph. Brand icons are in a font of their own, which has
 *   no bold; the solid font is tried first.
 */
export function iconRule(key, glyph, fa = false) {
    const app = normaliseName(key);
    if (!app || !glyph) return '';
    const font = fa ? ' font-family: "Font Awesome 6 Free", "Font Awesome 6 Brands"; font-weight: 900; font-synthesis: none;' : '';
    return `.custom-eye-app-${app} .custom-eye-app::before { content: ${JSON.stringify(glyph)}; width: auto; height: auto; border-radius: 0; `
        + `background: none; color: var(--element-app-accent, currentColor); font-size: 1.2em; line-height: 1; letter-spacing: 0;${font} }`;
}
