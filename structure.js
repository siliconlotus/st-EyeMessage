// The inside of a <screen>. The model may nest tags of its own naming; they are drawn by their
// shape, not by a fixed vocabulary. Pure functions, no SillyTavern imports.
import { CALLOUTS, declarations, escapeHtml, exactColour, htmlColours, icons, parseAttrs, inlineMarks, lines, safeAlign, safeColour, span, withStyle } from './html.js';

// HTML that is text, not structure: what formats words, and blocks of text such as a paragraph, a list, a quote or a
// table. It is kept in the text as written, so in a letter or on a screen a list is a list. HTML that holds things
// (div, section, header) or names one (time, label) is structure, as a model uses it.
const INLINE = new Set(`b i em strong u s strike del ins code kbd samp small big sub sup span font q mark a abbr cite
    dfn bdi bdo ruby rt rp wbr img tt p blockquote pre ul ol li dl dt dd table caption thead tbody tfoot tr th td colgroup
    col figure figcaption`.split(/\s+/));
// HTML that is HTML only inside its container: elsewhere <caption> or <dt> is a model's field of that name.
const CONTAINED = { caption: 'table', thead: 'table', tbody: 'table', tfoot: 'table', tr: 'table', th: 'table', td: 'table',
    colgroup: 'table', col: 'table', li: 'list', dt: 'dl', dd: 'dl' };
const CONTAINER = { table: 'table', ul: 'list', ol: 'list', dl: 'dl' };
// HTML whose content is text as written, where a tag is quoted rather than meant.
const VERBATIM = new Set(['code', 'pre', 'kbd', 'samp']);
// A name ends at a space, "/" or ">", so <https://example.com> and <bob@example.com> are not tags.
const TAG = /<(\/?)([A-Za-z][\w.-]*)(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;

// The bare words straight after a tag's first one, as in <Total Volume>. Words with "=" are attributes.
const MORE_NAME = /^(?:\s+[A-Za-z][\w.-]*(?![\w.-]|\s*=))+/;
const moreName = rawAttrs => rawAttrs.match(MORE_NAME)?.[0].replace(/\s+/g, ' ') ?? '';

/** Closes a quote that was left open at the end of its tag: <lot name="Lot 2>. A ">" inside a closed quote is left alone. */
const closeQuotes = text => text.replace(/(<[A-Za-z][^<>]*="[^"<>]*)>(?=[^"<]*(?:<|$))/g, '$1">');

/**
 * Reads nested tags into a tree. A name of several words is one name when the closing tag repeats it, or
 * when the tag closes itself; otherwise the words after the first are not part of the name. It is forgiving: a tag left open is closed at the end, a closing tag
 * with no opener is ignored, and formatting tags stay in the text.
 * @param {string} text
 * @returns {XmlNode} The root; its children are the top-level text and elements.
 * @typedef {{name: string, words: string, attrs: Record<string, string>, children: (XmlNode|string)[]}} XmlNode
 */
const isWebLink = attrs => /\bhref\s*=\s*["']?\s*(?:https?:|mailto:)/i.test(attrs);
/** Whether words follow on the same line after the </a> that closes a link opened at `from`. */
function wordsAfterLink(text, from) {
    const close = /<\/a\s*>/i.exec(text.slice(from));
    return !!close && text.slice(from + close.index + close[0].length).split(/[<\n]/)[0].trim() !== '';
}
export function parseTree(text) {
    const root = { name: '', words: '', attrs: {}, children: [] };
    const open = [root];
    const top = () => open[open.length - 1];
    let last = 0;
    // Where the tag before this one ended, so the words right next to a tag can be read.
    let edge = 0;
    let verbatim = '';
    const inHtml = { table: 0, list: 0, dl: 0 };
    // Text runs on in one string, a <br> included, so a blank line made of them is still one.
    const addText = (more) => {
        const kids = top().children;
        if (typeof kids.at(-1) === 'string') kids[kids.length - 1] += more;
        else kids.push(more);
    };
    for (const m of text.matchAll(TAG)) {
        const [whole, closing, rawName, rawAttrs, selfClosing] = m;
        const name = rawName.toLowerCase();
        const wordsBefore = text.slice(edge, m.index).split('\n').at(-1).trim();
        edge = m.index + whole.length;
        // Inside code, a tag is text until the code closes.
        if (verbatim) { if (closing && name === verbatim) verbatim = ''; continue; }
        // A link is HTML when it links somewhere on the web, or sits in a sentence; an <a> on a line of its own that
        // does not, such as a page of the story's own site, or closes one that did not, is a choice.
        const field = name === 'a' && (closing ? open.some(node => node.name === 'a') : !isWebLink(rawAttrs) && !wordsBefore && !wordsAfterLink(text, edge))
            || CONTAINED[name] && !inHtml[CONTAINED[name]];
        if (INLINE.has(name) && !field) {
            if (CONTAINER[name] && !selfClosing) inHtml[CONTAINER[name]] += closing ? -1 : 1;
            // Code left open is no code: what follows it is still read.
            if (VERBATIM.has(name) && !closing && !selfClosing && new RegExp(`</${name}\\s*>`, 'i').test(text.slice(m.index + whole.length))) verbatim = name;
            continue;
        }
        const before = text.slice(last, m.index);
        if (before) addText(before);
        last = m.index + whole.length;
        if (name === 'br') { addText('\n'); continue; }
        if (closing) {
            const at = open.map(n => n.name).lastIndexOf(name);
            if (at > 0) {
                open[at].words = name + moreName(rawAttrs);
                open.length = at;
            }
            continue;
        }
        const node = { name, words: name + (selfClosing ? moreName(rawAttrs) : ''), attrs: parseAttrs(rawAttrs), children: [] };
        // disabled is a flag, as in HTML: <button disabled>.
        if (/(?:^|\s)disabled(?![\w=-])/i.test(rawAttrs.replace(/"[^"]*"|'[^']*'/g, ''))) node.attrs.disabled ??= '';
        top().children.push(node);
        // <hr> holds nothing, so it is never left open around what follows it.
        if (!selfClosing && name !== 'hr') open.push(node);
    }
    if (last < text.length) addText(text.slice(last));
    return root;
}

const elements = node => node.children.filter(c => typeof c !== 'string');
const textOf = node => node.children.filter(c => typeof c === 'string').join('').trim();
/** All the words in a tag and the tags inside it, one space between. */
const allText = node => node.children.map(c => typeof c === 'string' ? c : allText(c)).join(' ').replace(/\s+/g, ' ').trim();
const html = raw => lines(htmlColours(inlineMarks(raw.trim())));

/** "quest_log" -> "Quest log", "active" -> "Active". */
function words(name) {
    const text = name.replace(/[_.-]+/g, ' ').trim();
    return text ? text[0].toUpperCase() + text.slice(1) : '';
}
/** As `words`, but a tag name of three letters or fewer is an abbreviation: "hp" -> "HP", "str" -> "STR". */
const label = name => name.replace(/[_.-]+/g, '').length <= 3 ? words(name).toUpperCase() : words(name);

const NAMING = ['name', 'label', 'title'];
const givenName = node => NAMING.map(k => node.attrs[k]).find(Boolean);
/** An id is what the thing is called on screen: a name if it has words ("File B: The Tank"), else a number or code after its tag ("Slot 2"). */
const idName = ({ attrs, words }, bare = false) => { const id = attrs.id?.trim(); return id && (bare || /\s/.test(id) ? id : `${label(words)} ${id}`); };
const naming = node => givenName(node) || idName(node) || '';
const isBar = node => node.attrs.value !== undefined && node.attrs.max !== undefined
    && Number.isFinite(Number(node.attrs.value)) && Number(node.attrs.max) > 0;

/** Lines made apart from the paper they are on, as on real paper: a letterhead and a footer are printed and a
 *  signature signed, whatever made the rest, and a subtitle goes with the title. A news story has a headline, what
 *  goes under it, who wrote it and where from; none of those words means anything else, so they are lines on any
 *  object. A note on paper is jotted on it, as text written between its tags is, so it is drawn as that is. Each,
 *  holding only text, is a line of its own: never a labelled row or a box. */
export const LINES = Object.assign(Object.create(null), { header: 'header', letterhead: 'header', footer: 'footer',
    signature: 'signature', subtitle: 'subtitle', subheading: 'subtitle', tagline: 'subtitle',
    headline: 'headline', subhead: 'subhead', byline: 'byline', dateline: 'dateline', note: 'sw-note' });
// A note that says more than its words and its look, such as who wrote it or a badge, is a field that shows them.
const lineOf = node => !elements(node).length
    && (node.name !== 'note' || Object.keys(node.attrs).every(key => lookKeys(node).includes(key))) && LINES[node.name];
const levelIn = (word = '') => Object.hasOwn(CALLOUTS, word.toLowerCase()) && CALLOUTS[word.toLowerCase()];
/** A callout's level, or false for a tag that is not one. A class, type or level that names a level is more
 *  particular than the tag, as WordPress's notice notice-warning is: <notice class="important">. */
export const calloutOf = ({ name, attrs }) => levelIn(name) && ([attrs.type, attrs.level, ...classNames(attrs)].map(levelIn).find(Boolean) || levelIn(name));
/** A callout's opening and its label: an icon, its name or its tag's word, and lozenges for what else it says. */
export function calloutHead(node) {
    const said = { ...node, attrs: Object.fromEntries(Object.entries(node.attrs).filter(([key, value]) => !(/^(type|level)$/.test(key) && levelIn(value)))) };
    return look(`<span class="eye-callout eye-callout-${calloutOf(node)}">`, node, css('--callout', colourOf(node)))
        + span('eye-callout-label', `<span>${escapeHtml(naming(node) || words(node.words))}</span>${span('eye-sw-chips', chips(said))}`);
}
// HTML's headings, which on paper that holds structure head what follows them, as a section's heading does.
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const isHeading = node => !elements(node).length && HEADINGS.includes(node.name);
// Tags drawn on their own, never packed into boxes beside other values.
// HTML's sections, which are one whatever they hold, and its parts of a page, which are never headed by their tag.
const SECTIONS = new Set(['section', 'article', 'aside']);
const STRUCTURE = new Set([...SECTIONS, 'header', 'footer', 'nav', 'main', 'div']);
// A bulleted point, as a list item is in HTML: <li> outside a list, or the word a model writes for one.
const BULLETS = new Set(['bullet', 'bullet_point', 'bulletpoint', 'bullet-point', 'li']);
const SOLO = new Set([...BULLETS, ...SECTIONS, 'button', 'a', 'link', 'hr', ...HEADINGS, ...Object.keys(LINES), ...Object.keys(CALLOUTS)]);

const css = (property, value) => value && `${property}:${value}`;
const colourOf = ({ attrs }) => safeColour(attrs.color ?? attrs.colour);
const isBanner = ({ attrs }) => builtIns(attrs).includes('eye-x-banner');
/** What a tag sits on, as its bg= gives it: painted, so taken as written. */
const groundOf = ({ attrs }) => exactColour(attrs.bg ?? attrs.background ?? '');
/** A banner's band, as its bg= gives it: painted, so taken as written, not tuned to the reader's theme. */
const bandOf = node => isBanner(node) ? groundOf(node) : '';
/** The colour of a tag's words. On a banner color= is the band, and its words are chosen to read on it, unless bg=
 *  gives the band: then color= is the words, as in CSS, taken as written as the band is. */
const inkOf = node => !isBanner(node) ? colourOf(node) : bandOf(node) && exactColour(node.attrs.color ?? node.attrs.colour);
/** An element's align, as CSS. */
const alignOf = ({ attrs }) => css('text-align', safeAlign(attrs.align ?? attrs['text-align']));
/** The same, for a heading, whose name and lozenges are laid out side by side. */
const justifyOf = ({ attrs }) => css('justify-content', safeAlign(attrs.align ?? attrs['text-align']).replace('justify', ''));
/** A value longer than a box holds (about 60 characters, as isCell measures) is prose: sentences, not a readout. */
const isProse = node => textOf(node).length > 60;
const coloured = (node, value) => withStyle(span(isProse(node) ? 'eye-sw-value eye-sw-prose' : 'eye-sw-value', value), css('color', inkOf(node)));
/** Attributes that are read as a look. A color or align that is only a fact about the thing (color="roan") is not one. */
const lookKeys = ({ attrs }) => Object.keys(attrs).filter(key => key === 'style' || key === 'class'
    || (key === 'color' || key === 'colour') && safeColour(attrs[key])
    || (key === 'align' || key === 'text-align') && safeAlign(attrs[key])
    || (key === 'bg' || key === 'background') && exactColour(attrs[key]));

// What a value is on paper that lays it out by what it is: a receipt's price and total, a telegram's message.
const PARTS = Object.assign(Object.create(null), Object.fromEntries(Object.entries({
    item: 'item name description desc product service', qty: 'qty quantity', price: 'price unit_price cost amount',
    total: 'total grand_total total_due amount_due balance_due line_total', body: 'body message text content',
}).flatMap(([part, names]) => names.split(' ').map(name => [name, part]))));
// Only such paper marks them (byPart, set as each object is drawn); on any other, a name or a price is a field.
let byPart = false;
const partOf = name => byPart && PARTS[name.toLowerCase().replace(/[-.]/g, '_')];
const partClass = name => partOf(name) ? ` eye-is-${partOf(name)}` : '';

// An attribute that modifies the value it is on: grade Fraction, badge "Platinum +40%".
const MODIFIERS = new Set(['badge', 'alert']);

/**
 * The attributes that say something more about a thing, as small tags beside it: level="2", new="true".
 * @param {boolean} [named] Whether the thing is called by its id when it has no name, so the id is not shown twice.
 */
function chips(node, named = true) {
    const laidOut = elements(node).length && columnsOf(node.attrs) !== undefined;
    const used = new Set([...(laidOut ? ['columns'] : []), ...NAMING, ...(named && !givenName(node) ? ['id'] : []), ...lookKeys(node), 'section-style', ...(isBar(node) ? ['value', 'max', 'chart'] : [])]);
    return Object.entries(node.attrs).filter(([key]) => !used.has(key)).map(([key, value]) => {
        if (/^(false|no|0)$/i.test(value)) return '';
        if (MODIFIERS.has(key) && value) return span(`eye-sw-chip eye-sw-${key}`, icons(escapeHtml(value)));
        if (/^(true|yes)$/i.test(value) || value === '') return span('eye-sw-chip', escapeHtml(words(key)));
        if (/^(date|time|status|state|type|kind|rank|tier|rarity)$/.test(key)) return span('eye-sw-chip', icons(escapeHtml(words(value))));
        const name = `${escapeHtml(words(key))}${/^[+\-−#]?\d/.test(value) ? '' : ':'} `;
        return span(`eye-sw-chip${partClass(key)}`, `${partOf(key) ? span('eye-chip-key', name) : name}${icons(escapeHtml(value))}`);
    }).join('');
}

/** A short value with nothing else to it but a look or a modifier, such as <str>7</str>: one that fits two lines
 *  of half a screen's width, about 60 characters, and is one value, not lines or a list. A run of these is laid
 *  out side by side, wrapping where long. */
const isCell = (node, length = textOf(node).length) => !elements(node).length && Object.keys(node.attrs).every(key => MODIFIERS.has(key) || lookKeys(node).includes(key)) && textOf(node).length > 0 && !textOf(node).includes('\n') && length <= 60;

/** A bar drawn as a gauge: 'ring' for chart="ring" or "donut", 'column' for chart="column" or "vertical"; otherwise ''. */
const gaugeOf = ({ attrs }) => /^(ring|donut)$/i.test(attrs.chart ?? '') ? 'ring' : /^(column|vertical)$/i.test(attrs.chart ?? '') ? 'column' : '';
const isGauge = node => node && isBar(node) && gaugeOf(node);

/** A bar; with chart="ring" (or "donut") drawn round, its count in the hole; with chart="column" (or "vertical") standing up. */
// Classes the stylesheet draws, as eye-x-name: effects for any box, and themes for a screen.
export const BUILT_INS = new Set(['banner', 'hazard', 'glow', 'pulse', 'blink', 'flicker', 'cut', 'brackets', 'scanlines', 'ticks', 'runes', 'caps', 'uppercase', 'cursive', 'inline', 'stacked', 'breadcrumb', 'hud', 'dashboard', 'terminal',
    'text-start', 'text-center', 'text-end', 'text-justify']);
export const classNames = attrs => (attrs.class ?? '').toLowerCase().split(/\s+/).filter(Boolean);
/** The built-in classes a tag asks for, as the classes to put on its box. */
// A word a model may write for a look, never taught: in web code a console is a text terminal.
const LOOK_ALIAS = { console: 'terminal', striped: 'hazard', stripes: 'hazard', 'hazard-stripes': 'hazard', path: 'breadcrumb', trail: 'breadcrumb', script: 'cursive',
    smallcaps: 'caps', 'small-caps': 'caps', 'text-uppercase': 'uppercase',
    // Bootstrap's and Tailwind's names for where text stands, and the plain words.
    'text-left': 'text-start', 'text-right': 'text-end', center: 'text-center', centered: 'text-center', justify: 'text-justify', justified: 'text-justify' };
export const builtIns = attrs => [...new Set(classNames(attrs).map(name => LOOK_ALIAS[name] ?? name).filter(name => BUILT_INS.has(name)))].map(name => `eye-x-${name}`);
// What set it, and so its letterforms: the way of writing its class names, the last one if there are several.
export const MAKER = Object.assign(Object.create(null), { printed: 'printed', typed: 'typed', handwritten: 'hand', till: 'till' });
export const makerOf = words => words.map(w => MAKER[w]).filter(Boolean).at(-1);

/**
 * A path, as class="breadcrumb" asks: one value of levels, from the most general to the most particular. Its levels
 * are, in the order written, its attributes' values, its text split at / > › » or →, or a JSON list, and the values
 * of the plain fields inside it. Anything inside it that cannot be a level, such as a bar, is drawn after it, as it
 * would be anyway. The levels are never reordered.
 * @returns {XmlNode[]} The path, as a field whose value is its levels, then whatever else was inside it.
 */
function asPath(node) {
    const keep = new Set([...NAMING, 'id', 'section-style', ...MODIFIERS, ...lookKeys(node)]);
    const levels = Object.entries(node.attrs).filter(([key]) => !keep.has(key)).map(([, value]) => icons(escapeHtml(value)));
    const rest = [];
    for (const child of node.children) {
        if (typeof child === 'string') levels.push(...splitLevels(child));
        else if (isLevel(child)) levels.push(inlineMarks(textOf(child)));
        else rest.push(child);
    }
    const crumbs = levels.map(level => level.trim()).filter(Boolean);
    const attrs = Object.fromEntries(Object.entries(node.attrs).filter(([key]) => keep.has(key)));
    return [{ ...node, attrs, children: [crumbs.join(' › ')], crumbs }, ...rest];
}
const isLevel = node => !elements(node).length && !isBar(node) && !['button', 'a', 'link', 'hr'].includes(node.name) && textOf(node) && !textOf(node).includes('\n');
const SEPARATOR = /\s*(?:\/|›|»|→|>)\s*/;
/** Text as levels: a JSON list's items, or the text split at its separators, leaving any tag in it whole. */
function splitLevels(text) {
    const raw = text.trim();
    if (/^\[[\s\S]*\]$/.test(raw)) {
        try {
            const list = JSON.parse(raw.replace(/[“”]/g, '"'));
            if (Array.isArray(list)) return list.map(item => inlineMarks(String(item)));
        } catch { /* not a list: it is split as text */ }
    }
    const tags = [];
    return raw.replace(/<[^>]*>/g, tag => `\u0000${tags.push(tag) - 1}\u0000`).split(SEPARATOR)
        .map(level => inlineMarks(level.replace(/\u0000(\d+)\u0000/g, (_, i) => tags[i])));
}
/** Children, with each path among them laid out as its levels and then the rest of what was in it. */
const withPaths = children => children.flatMap(child => typeof child !== 'string' && !child.crumbs && builtIns(child.attrs).includes('eye-x-breadcrumb') ? asPath(child) : [child]);
/** A value as HTML: a path's levels, each but the first after a dimmed ›, or its text. */
const valueOf = node => node.crumbs
    ? node.crumbs.map((level, i) => `${i ? '<span class="eye-sw-sep" aria-hidden="true">\u00a0› </span>' : ''}${span('eye-sw-crumb', level)}`).join('')
    : html(textOf(node));

// Styles defined by <styles> anywhere in the open chat, set before drawing, and the named styles of the screen
// being drawn: the chat's with the screen's own on top. CSS by lower-case name.
let chatStyles = new Map();
/** @param {Map<string, string>} styles From stylesInChat. An object's own box reads them too, before any screen is drawn. */
export const setChatStyles = styles => { chatStyles = named = styles; };
/** The names of the chat's styles, lower-case. */
export const chatStyleNames = () => [...chatStyles.keys()];
let named = chatStyles;
// How many columns the object being drawn sets its short values in: 'auto' packs them into boxes, 1 gives each a line,
// and more is even columns of boxes, at most that many.
let columns = 'auto';
/** Whether a value is a number of columns to lay out in, or 'auto'. */
export const isColumns = value => value === 'auto' || Number.isInteger(value) && value >= 1 && value <= 6;
/** The columns a tag that holds others asks for with columns=, or undefined: columns="38" is a temple's. */
export const columnsOf = ({ columns: asked = '' }) => [asked.trim().toLowerCase(), Number(asked.trim() || NaN)].find(isColumns);
// Whom a memo is to and from. In one column, each of several is named, where any other run of one tag is a list.
const PEOPLE = new Set(['to', 'cc', 'bcc', 'from', 'attn']);
const definitions = node => elements(node).map(def => [def.name.toLowerCase(), textOf(def)]);
/**
 * Every style defined in a chat's messages, by lower-case name, the later definition winning.
 * @param {string} [saved] Styles saved for the chat, as the inside of a <styles> block. The chat's own replace them.
 */
export const stylesInChat = (chat, saved = '') => new Map([{ mes: `<styles>${saved.replace(/<\/?styles>/gi, '')}</styles>` }, ...chat].flatMap(message => [...(message?.mes ?? '').matchAll(/<styles>([\s\S]*?)<\/styles>/gi)]
    .flatMap(([, inside]) => definitions(parseTree(closeQuotes(inside))))));
/**
 * The saved styles' text with one style set, renamed or, with null for its CSS, deleted. The rest is left as typed.
 * @param {string} [as] Its new name.
 */
export function savedWith(saved, name, css, as = name) {
    const tag = name.replace(/\./g, '\\.');
    // One left open ends where the next begins. A "<" in CSS is only ever inside a data: address, where %3C is the same.
    const every = new RegExp(`<${tag}(?=[\\s>])[^>]*>(?:[\\s\\S]*?</${tag}\\s*>|[^<]*)`, 'gi');
    let line = css === null ? '' : `<${as}>${declarations(css).join(';').replace(/\s*\n\s*/g, ' ').replace(/</g, '%3C')}</${as}>\n`;
    const text = saved.replace(/<\/?styles>/gi, '').replace(every, () => { const put = line; line = ''; return put; });
    return `${text}\n${line}`.replace(/\n\s*\n/g, '\n').trim();
}
/**
 * The styles a new reply can count on. A swipe or a regenerate replaces the last reply, so its styles are left out.
 * @param {{mes?: string, is_user?: boolean}[]} chat
 * Saved styles count only once a message or the Author's Note uses them, so other chats are not told of them.
 * @param {string} [type] SillyTavern's generation type.
 * @param {string} [saved] As for stylesInChat.
 * @param {string[]} [notes] The Author's Notes in effect.
 */
export function stylesForReply(chat, type, saved = '', notes = []) {
    const kept = /^(swipe|regenerate)$/.test(type) && chat.at(-1)?.is_user === false ? chat.slice(0, -1) : chat;
    // Only class= counts: a tag or a type= of the same name may be a field or HTML that has nothing to do with it.
    const used = new Set([...notes, ...kept.map(message => message?.mes ?? '')].flatMap(text =>
        [...text.matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].flatMap(([, a, b, c]) => classNames({ class: a ?? b ?? c }))));
    return new Map([...[...stylesInChat([], saved)].filter(([name]) => used.has(name)), ...stylesInChat(kept)]);
}
/** The CSS of the named styles a tag's class names, in the order named, each read through `as`. */
export const namedCss = (attrs, as = css => css) => classNames(attrs).map(name => named.get(name)).filter(Boolean).map(css => as(css)).join(';');
/**
 * Opens a box with its built-in classes: its named styles first, then the tag's colour for those classes and the
 * given CSS, its own attributes, then its own style, so a tag's own beats a style it names.
 */
const look = (open, node, ...css) => lookOver('', open, node, ...css);
/** As look, over a default its parent gives, such as section-style, which comes before all of the tag's own. */
function lookOver(under, open, node, ...css) {
    // A blank line before it in the writing.
    // A way of writing on a part is that part's own, as a handwritten note on a printed flyer.
    const way = makerOf(classNames(node.attrs));
    const classes = [...builtIns(node.attrs), ...(way ? [`eye-w-${way}`] : []), ...(node.gap ? ['eye-sw-gap'] : [])];
    const opened = classes.length ? open.replace(/class="([^"]*)"/, (_, c) => `class="${c} ${classes.join(' ')}"`) : open;
    return withStyle(opened, under, namedCss(node.attrs), classes.length && colourOf(node) && `--element-tint:${colourOf(node)}`, bandOf(node) ? `--element-band:${bandOf(node)}` : groundOf(node) && `background-color:${groundOf(node)}`, ...css, node.attrs.style);
}

/** A <title> written as the object's first part, drawn as its title: under is what the object gives its title. */
export const titleLine = (attrs, text, under) =>
    `${lookOver(under, '<span class="eye-title">', { attrs }, alignOf({ attrs }), css('color', inkOf({ attrs })))}${html(text)}</span>`;

function bar(node) {
    const value = Number(node.attrs.value);
    const max = Number(node.attrs.max);
    const width = Math.max(0, Math.min(100, Math.round(value / max * 100)));
    const name = span('eye-sw-label', escapeHtml(naming(node) || label(node.words)));
    const count = span('eye-sw-count', `${escapeHtml(node.attrs.value)} / ${escapeHtml(node.attrs.max)}`);
    const kind = gaugeOf(node);
    const open = look(`<span class="eye-sw-bar eye-sw-${kind}" data-name="${escapeHtml(node.name)}">`, node, `--element-fill:${width}%`, css('--element-bar', colourOf(node)));
    if (kind === 'ring') return `${open}<span class="eye-sw-dial">${count}</span>${name}${chips(node)}</span>`;
    if (kind === 'column') return `${open}${count}<span class="eye-sw-gauge"></span>${name}${chips(node)}</span>`;
    // Segments: one block for each unit of a small max, else twenty, filled to the nearest whole block.
    const segments = /^segments?$/i.test(node.attrs.chart ?? '') && (Number.isInteger(max) && max <= 20 ? max : 10);
    const filled = segments ? Math.round(Math.round(width / 100 * segments) / segments * 100) : width;
    return look(`<span class="eye-sw-bar${segments ? ' eye-sw-segments' : ''}" data-name="${escapeHtml(node.name)}">`, node, segments && `--element-segs:${segments}`, css('--element-bar', colourOf(node)))
        + name + `<span class="eye-sw-track"><span class="eye-sw-fill" style="width:${filled}%"></span></span>` + count
        + chips(node) + '</span>';
}

/**
 * One element, drawn by its shape:
 * - with value and max: a bar, a ring or a column;
 * - with elements inside: a section, headed by a short line of text before its first element if it has one,
 *   else by its name, and styled by the section-style of the screen and the sections around it, then by its own
 *   style. Any other text in it is a note in its place;
 * - otherwise: a row. One of several siblings with the same name is a list item and shows no label.
 */
/** Whether `draw` makes a row of a node: a label or key, a value and lozenges. */
const isBullet = node => node && BULLETS.has(node.name) && isRow(node);
const isRow = node => !SECTIONS.has(node.name) && !isBar(node) && node.name !== 'hr' && !isHeading(node) && !lineOf(node) && !calloutOf(node) && !elements(node).length;
function draw(node, listed, sectionStyle, widths) {
    if (isBar(node)) return bar(node);
    if (node.name === 'hr') return `${look('<span class="eye-sw-rule">', node, css('border-color', colourOf(node)))}</span>`;
    if (isHeading(node)) return `${look('<span class="eye-sw-heading">', node, alignOf(node), css('color', inkOf(node)))}${html(textOf(node))}</span>`;
    if (lineOf(node)) return `${look(`<span class="eye-sw-line eye-${lineOf(node)}">`, node, alignOf(node), css('color', inkOf(node)))}${html(textOf(node))}</span>`;
    const inside = elements(node);
    const text = textOf(node);
    if (calloutOf(node)) return `${calloutHead(node)}${span('eye-callout-text', inside.length ? drawMixed(node.children, sectionStyle, widths) : html(text))}</span>`;
    if (inside.length || SECTIONS.has(node.name)) {
        const first = inside.length ? node.children.indexOf(inside[0]) : 0;
        const before = node.children.slice(0, first).join('').trim();
        const titled = before.length <= 40 && !before.includes('\n') && before;
        // HTML's own parts are not named on the page, so they are headed only by what names them.
        const heading = titled ? html(before) : escapeHtml(naming(node) || (STRUCTURE.has(node.name) ? '' : label(node.words)));
        // A heading that is only the tag's name, which writing does not show.
        const tagName = !titled && !naming(node);
        const within = [sectionStyle, node.attrs['section-style']].filter(Boolean).join(';');
        const tags = chips(node, !titled);
        // An inline group reads as one field drawn compactly, so it is framed as a box, like the fields beside it.
        const inline = classNames(node.attrs).includes('inline');
        // Its columns are its own and those of the sections in it; what comes after it has the object's again.
        const outside = columns;
        columns = columnsOf(node.attrs) ?? columns;
        const body = (inline ? strip : drawMixed)(titled ? node.children.slice(first) : node.children, within, widths);
        columns = outside;
        return lookOver(sectionStyle, `<span class="${inline ? 'eye-sw-cell eye-sw-boxed' : 'eye-sw-group'}">`, node, css('--element-accent', colourOf(node)))
            + `${heading || tags ? withStyle(span(tagName ? 'eye-sw-heading eye-sw-tag' : 'eye-sw-heading', tags ? `<span>${heading}</span>${span('eye-sw-chips', tags)}` : heading), alignOf(node), tags && justifyOf(node), css('color', inkOf(node))) : ''}`
            + `${body}</span>`;
    }
    // A list item shows no label, so its id stands alone: "INV-809", not "Item INV-809". Before a value it is a key in
    // a column of its own, as a list's marker is, so the words it leads wrap under themselves and not under it.
    // A bulleted point with no name of its own has a bullet for its key.
    const title = listed ? givenName(node) || idName(node, true) || (isBullet(node) ? '•' : '') : naming(node);
    const value = text ? valueOf(node) : '';
    const shown = listed
        ? title && value ? withStyle(span('eye-sw-key', escapeHtml(title)), css('color', inkOf(node))) + ` ${coloured(node, value)}`
            : coloured(node, escapeHtml(title) || value)
        : span('eye-sw-label', escapeHtml(title || label(node.words))) + coloured(node, value);
    return `${look(`<span class="eye-sw-row${partClass(node.name)}">`, node, alignOf(node))}${shown}${span('eye-sw-chips', chips(node))}</span>`;
}

/** A choice the reader can make: a button, its words or its name in a box, or a link, as HTML has them. Pressed, it
 *  puts its value, else its words, in the reader's reply; a disabled one is greyed and cannot be pressed. */
const off = ({ attrs }) => attrs.disabled !== undefined && !/^(false|no|0)$/i.test(attrs.disabled);
const isChoice = node => node?.name === 'button' || ['a', 'link'].includes(node?.name) && !elements(node).length;
const choice = node => {
    const kind = node.name === 'button' ? 'button' : 'link';
    // What it puts in the reply, shown when it is pointed at, as it differs from the words on it.
    const said = node.attrs.value?.trim();
    const value = said ? ` value="${escapeHtml(said)}" title="${escapeHtml(said)}"` : '';
    return `${look(`<button type="button" class="eye-sw-${kind} eye-sw-choice${off(node) ? ' eye-sw-disabled' : ''}"${value}${off(node) ? ' disabled' : ''}>`, node, css('color', inkOf(node)))}`
        + `${html(textOf(node)) || escapeHtml(naming(node) || allText(node))}</button>`;
};

/** The numbers of columns that split n boxes evenly, most first: six go 6, 3 + 3 or 2 + 2 + 2 and never 4 + 2. */
const evenSplits = n => [...new Set(Array.from({ length: n }, (_, rows) => Math.ceil(n / (rows + 1))))].filter(c => c > 1);
/** From n columns down to two. */
const upTo = n => Array.from({ length: n - 1 }, (_, i) => n - i);
/**
 * The width of each box, as CSS, in the most of these numbers of columns that fits. A number is ruled out by a basis
 * too wide to use when its boxes, each at least the stylesheet's --w, do not fit, and min() takes the narrowest left.
 * A browser cannot balance boxes by itself.
 */
const boxBasis = counts => `min(100%, ${counts.map(c => `max(calc((100% - ${c - 1} * var(--gap)) / ${c} - 0.5px), `
    + `calc((${c} * var(--w) + ${c - 1} * var(--gap) - 100%) * 999))`).join(', ')})`;

/** Boxes whose widest is at most this many times their narrowest are alike, and share even columns. A box is
 *  measured with its padding, about three characters, so 5 and 8 characters are alike and 5 and 35 are not. */
const ALIKE = 1.5;
const PADDING = 3;
/** A box's value of more characters than this starts on two lines, so it can share a row with smaller boxes. */
const ONE_LINE = 24;

/** The fewest characters a line can hold and still take the text in two lines, breaking only between words. */
function twoLines(text) {
    const words = text.trim().split(/\s+/);
    let least = text.length;
    for (let i = 1; i < words.length; i++) least = Math.min(least, Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length));
    return least;
}

/**
 * The children of a node. Short plain values next to each other sit side by side; everything else is stacked. Loose text is a note.
 * @param {Map<string, {len: number, two: number}>} [widths] For a record among others like it, each of its fields'
 *   longest value in any of them, and the widest line any of them needs on two lines, so a field is laid out the same
 *   in all, as a column of a table is.
 */
function drawAll(parent, sectionStyle, widths) {
    const inside = elements(parent);
    const counts = new Map();
    for (const node of inside) counts.set(node.words, (counts.get(node.words) ?? 0) + 1);
    const repeated = node => counts.get(node.words) > 1 && !(columns === 1 && PEOPLE.has(node.name));
    // Records of one name share their fields' widths.
    const shared = new Map();
    for (const node of inside.filter(node => repeated(node) && elements(node).length)) {
        const fields = shared.get(node.words) ?? new Map();
        for (const field of elements(node)) {
            const was = fields.get(field.words) ?? { len: 0, two: 0 };
            fields.set(field.words, { len: Math.max(was.len, textOf(field).length), two: Math.max(was.two, twoLines(textOf(field))) });
        }
        shared.set(node.words, fields);
    }
    const length = node => widths?.get(node.words)?.len ?? textOf(node).length;
    const twoLine = node => widths?.get(node.words)?.two ?? twoLines(textOf(node));
    const allShort = inside.every(node => isCell(node, length(node)));
    const isShort = node => columns !== 1 && node && !SOLO.has(node.name) && isCell(node, length(node)) && (allShort || !repeated(node));
    const isLong = node => node && !isShort(node) && !elements(node).length && !isBar(node) && !SOLO.has(node.name) && !repeated(node);
    const cell = (node, ...sized) => look(`<span class="eye-sw-cell${partClass(node.name)}">`, node, alignOf(node), ...sized) + span('eye-sw-label', escapeHtml(label(node.words)))
        + `${coloured(node, valueOf(node))}${span('eye-sw-chips', chips(node))}</span>`;
    let out = '';
    for (let i = 0; i < inside.length;) {
        let end = i;
        // Rings and columns next to each other are laid out together: in one row if they fit, else two to a row.
        // Short values in cells are laid out the same way.
        while (isGauge(inside[end])) end++;
        if (end - i > 1) {
            out += `<span class="eye-sw-gauges" style="--n:${end - i}">${inside.slice(i, end).map(node => draw(node)).join('')}</span>`;
            i = end;
            continue;
        }
        // Buttons and links next to each other are a row of them, as a dialog's or a menu's are.
        end = i;
        while (isChoice(inside[end])) end++;
        if (end > i) {
            out += `<span class="eye-sw-buttons">${inside.slice(i, end).map(choice).join('')}</span>`;
            i = end;
            continue;
        }
        // Bulleted points next to each other are one bulleted list, each its words after a bullet.
        end = i;
        while (isBullet(inside[end])) end++;
        if (end > i) {
            out += `<span class="eye-sw-list eye-sw-bullets">${inside.slice(i, end).map(node => draw(node, true, sectionStyle)).join('')}</span>`;
            i = end;
            continue;
        }
        // A long value between short ones is drawn after them, so the short ones pack into boxes together. The
        // markup keeps the written order, and the items of a list are never moved.
        end = i;
        for (let j = i; isShort(inside[j]) || isLong(inside[j]); j++) if (isShort(inside[j])) end = j + 1;
        const shorts = inside.slice(i, end).filter(isShort);
        if (isShort(inside[i]) && shorts.length > 1) {
            const size = node => Math.max(length(node), label(node.words).length);
            const longest = Math.max(...shorts.map(size));
            // The least a box can be: its label, or its value, a long one on two lines.
            const least = node => Math.max(label(node.words).length, length(node) > ONE_LINE ? twoLine(node) : length(node));
            if (columns !== 'auto') {
                // The number asked for matters more than one line to a value, so any may take two before a column is lost.
                const narrowest = Math.max(...shorts.map(node => Math.max(label(node.words).length, twoLine(node))));
                out += `<span class="eye-sw-cells" style="--len:${narrowest};--basis:${boxBasis(upTo(Math.min(columns, shorts.length)))}">`
                    + `${inside.slice(i, end).map(node => isShort(node) ? cell(node) : draw(node)).join('')}</span>`;
            } else if (longest + PADDING <= ALIKE * (Math.min(...shorts.map(size)) + PADDING)) {
                // Boxes alike share even columns, each as wide as the group's longest value or label.
                out += `<span class="eye-sw-cells" style="--len:${longest};--basis:${boxBasis(evenSplits(shorts.length))}">`
                    + `${inside.slice(i, end).map(node => isShort(node) ? cell(node) : draw(node)).join('')}</span>`;
            } else {
                // Boxes unlike each start at their own width, a long value's on two lines, and the spare room goes
                // to those with more to show, so a sin takes it and a one-digit level stays small.
                const own = node => cell(node, `--len:${least(node)}`, `--grow:${size(node) - least(node) + 1}`);
                out += `<span class="eye-sw-cells eye-sw-fit">${inside.slice(i, end).map(node => isShort(node) ? own(node) : draw(node)).join('')}</span>`;
            }
            i = end;
        } else if (repeated(inside[i]) && isRow(inside[i])) {
            // A run of list items of one tag shares its columns, so keys, words and lozenges line up whatever
            // the keys are.
            end = i;
            while (inside[end]?.words === inside[i].words && isRow(inside[end])) end++;
            out += `<span class="eye-sw-list">${inside.slice(i, end).map(node => draw(node, true, sectionStyle)).join('')}</span>`;
            i = end;
        } else {
            out += draw(inside[i], repeated(inside[i]), sectionStyle, shared.get(inside[i].words));
            i++;
        }
    }
    return `<span class="eye-sw-rows">${out}</span>`;
}

/** A field that can stand in a strip: one short value, with no bar, section or lines to it. */
const isField = node => !elements(node).length && !isBar(node) && !SOLO.has(node.name)
    && textOf(node).length > 0 && textOf(node).length <= 60 && !textOf(node).includes('\n');
/**
 * A group's fields as one strip, as class="inline" asks: each a small label and its value, flowing like text. The
 * fields stay tags, so a model fills in the same ones each time; only the drawing is closer. A field that is more
 * than a short value, such as a bar or a section, is drawn as it would be, between strips.
 */
function strip(children, sectionStyle) {
    const parts = [];
    let run = [];
    // What is not a field, such as a bar or a row of buttons, is drawn as anywhere else, those next to each other together.
    let rest = [];
    const flushRest = () => { if (rest.length) { parts.push(drawAll({ name: '', attrs: {}, children: rest }, sectionStyle)); rest = []; } };
    const flush = () => { if (run.length) { parts.push(`<span class="eye-sw-inline">${run.join('')}</span>`); run = []; } };
    for (const child of withPaths(children)) {
        if (typeof child === 'string') {
            if (child.trim()) { flush(); flushRest(); parts.push(span('eye-sw-note', html(child))); }
        } else if (isField(child)) {
            flushRest();
            run.push(`${look('<span class="eye-sw-field">', child)}${span('eye-sw-label', escapeHtml(naming(child) || label(child.words)))}`
                + `${coloured(child, valueOf(child))}${chips(child)}</span>`);
        } else {
            flush();
            rest.push(child);
        }
    }
    flush();
    flushRest();
    return parts.join('');
}

/** Children in order: each run of elements drawn together, each stretch of text between them a note in its place. */
function drawMixed(children, sectionStyle, widths) {
    const parts = [];
    let run = [];
    let gap = false;
    const flush = () => { if (run.length) { parts.push(drawAll({ name: '', attrs: {}, children: run }, sectionStyle, widths)); run = []; } };
    for (const child of withPaths(children)) {
        if (typeof child !== 'string') { run.push(gap ? { ...child, gap } : child); gap = false; continue; }
        // A blank line before a tag is kept, as a gap above it, and one after a tag as a gap above the text.
        const after = (run.length || parts.length) && /^[ \t]*\r?\n[ \t]*\r?\n/.test(child);
        gap = /\n[ \t]*\r?\n\s*$/.test(child);
        if (!child.trim()) continue;
        flush();
        parts.push(span(after ? 'eye-sw-note eye-sw-gap' : 'eye-sw-note', html(child)));
    }
    flush();
    return parts.join('');
}

/**
 * Whether the text is built of tags. Words that only look like tags are never closed and carry no
 * attributes, as in a terminal's `cp <from> <to>`.
 */
const isStructured = text => [...text.matchAll(TAG)].some(([, closing, name, attrs, selfClosing]) =>
    (closing || selfClosing || attrs.includes('=')) && (!INLINE.has(name.toLowerCase()) || name.toLowerCase() === 'a' && !isWebLink(attrs)) && name.toLowerCase() !== 'br');

/**
 * The body of a screen that uses nested tags, or null when it is plain lines.
 * @param {string} rawBody What is between the opening and the closing tag.
 * @param {{sectionStyle?: string, columns?: 'auto'|number, parts?: boolean}} [o] columns: 'auto' packs short values
 *   into boxes, 1 gives each a line, and more is even columns, at most that many. parts: whether to mark what each value is, for paper laid out by it.
 * @returns {string|null}
 */
export function structuredBody(rawBody, { sectionStyle, columns: across = 'auto', parts = false } = {}) {
    named = chatStyles;
    columns = across;
    byPart = parts;
    if (!isStructured(rawBody)) return null;
    const root = parseTree(closeQuotes(rawBody));
    // <styles> names some CSS once, for any tag to use with class="name". It is read, not drawn.
    const styles = root.children.filter(c => typeof c !== 'string' && c.name.toLowerCase() === 'styles');
    root.children = root.children.filter(c => !styles.includes(c));
    named = new Map([...chatStyles, ...styles.flatMap(definitions)]);
    if (!elements(root).length) return null;
    return `<span class="eye-sw">${drawMixed(root.children, sectionStyle)}</span>`;
}
