// Small HTML helpers shared by the renderers. Pure functions, no SillyTavern imports.

// Values may be quoted either way or, as HTML allows, not quoted at all: from=@alice.
const ATTR_RE = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

// An "&" that already starts a character reference is left alone: a model may write "&lt;" in an attribute.
export const escapeHtml = s => s.replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const REFERENCES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
/** Undoes the character references a model may write in an attribute. */
export const unescapeHtml = s => s.replace(/&(lt|gt|amp|quot|apos);/gi, (_, name) => REFERENCES[name.toLowerCase()]);

/** Reads the attributes of a tag into an object, keys in lowercase. */
export function parseAttrs(text) {
    const attrs = {};
    for (const m of text.matchAll(ATTR_RE)) attrs[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4]).trim();
    return attrs;
}

// The plain colour names. A mark on a background the model does not know is mixed with the object's text
// colour, so it reads on a light or a dark theme; a colour that paints a whole display is taken as given.
// A theme knows its own ground and turns that mix down with --element-mix.
const COLOURS = {
    red: '#f85149', crimson: '#d4203f', scarlet: '#ef4026', maroon: '#b4474a', rust: '#b5551d',
    orange: '#d9701f', amber: '#cf8f00', gold: '#bd8c00', yellow: '#bd8c00', brown: '#a1702f',
    green: '#2ea043', lime: '#5fbf24', olive: '#8a8f2a', emerald: '#13a16b',
    teal: '#159aa5', cyan: '#159aa5', turquoise: '#12a89c', blue: '#2f81f7', navy: '#3b62c9',
    indigo: '#6366f1', violet: '#9a6ef0', purple: '#a371f7', magenta: '#e35ac8', pink: '#e85aad',
    gray: '#7d8590', grey: '#7d8590', silver: '#9aa3ab', black: '#4a4f55',
};
// A colour by its numbers, or a mix: rgb(255 0 0), hsl(200 80% 60% / 0.7), color-mix(in srgb, red 60%, gold).
// One level of brackets inside, and only the characters a colour needs, so it can never end the CSS it is put in.
const COLOUR_FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\((?:[\w\s.,%#/-]|\([\w\s.,%#/-]*\))*\)$/;

/** Every colour name CSS knows. One the table above does not tune is taken as the browser draws it. */
export const CSS_COLOURS = new Set(`aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue
    blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan
    darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
    darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey
    dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey
    honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral
    lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue
    lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine
    mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise
    mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered
    orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
    rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
    slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow
    yellowgreen`.split(/\s+/));

/**
 * A colour from a color attribute, as CSS: a hex colour, a colour function, or a plain name. Otherwise ''.
 * @param {boolean} [raw] Whether a plain name is given as it is, rather than mixed with the text colour: a
 * screen's own `color` and `bg` paint its box, so `crimson` there is crimson and not a crimson-tinted grey.
 */
export function safeColour(value = '', raw = false) {
    const text = value.trim().toLowerCase();
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(text)) return value.trim();
    if (COLOUR_FUNCTION.test(text) && !/\b(?:url|expression|var|env|attr)\(/.test(text)) return value.trim();
    if (text === 'white') return raw ? '#fff' : 'var(--element-ink)';
    const colour = Object.hasOwn(COLOURS, text) ? COLOURS[text] : CSS_COLOURS.has(text) && text;
    if (!colour) return '';
    return raw ? colour : `color-mix(in srgb, ${colour} var(--element-mix, 58%), var(--element-ink))`;
}

/** A colour as CSS itself defines it, for an object that brings its own colours, such as paper, which no theme
 *  shades: bg="black" is black. Anything but a name is read as safeColour reads it. */
export function exactColour(value = '') {
    const name = value.trim().toLowerCase();
    // transparent, and currentColor, the colour the text already is, are colours too.
    return CSS_COLOURS.has(name) || name === 'transparent' || name === 'currentcolor' ? name : safeColour(value, true);
}

/** Where the model asked for text to stand, as a text-align value: left, center, right or justify. Otherwise ''. */
export function safeAlign(value = '') {
    const text = value.trim().toLowerCase().replace('centre', 'center').replace(/^(center|justifi?)(?:ed)?$/, (_, w) => w === 'center' ? w : 'justify');
    return /^(?:left|center|right|justify)$/.test(text) ? text : '';
}

// A Font Awesome icon, as a model writes one: the web's own <i class="fa-solid fa-anchor"></i>, or the shortcode
// :fa-anchor:. The classes that size, turn or animate an icon are not its name.
const ICON = /<i\s+class\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*?(?:\/>|>\s*<\/i>)|:(fa-[a-z0-9-]+):/gi;
const NOT_A_NAME = /^fa-(?:solid|regular|brands|light|thin|duotone|sharp|classic|\d*x|2?xs|sm|lg|2?xl|fw|li|ul|border|inverse|spin(?:-\w+)?|pulse|beat(?:-fade)?|fade|bounce|flip(?:-\w+)?|shake|rotate-\w+|pull-\w+|stack(?:-\w+)?|width-auto)$/;
const iconName = (classes = '', short = '') => short.toLowerCase()
    || classes.toLowerCase().split(/\s+/).filter(name => name.startsWith('fa-') && !NOT_A_NAME.test(name)).at(-1) || '';
/**
 * Text with each icon in it as an empty mark, eye-icon-fa-anchor, for a rule the extension writes once it knows the
 * icon's character. An <i> that names no icon is left as it is.
 */
export const icons = s => s.replace(ICON, (whole, double, single, short) => {
    const name = iconName(double ?? single, short);
    return name ? `<i class="eye-icon eye-icon-${name}"></i>` : whole;
});
/** The icons drawn in some HTML, by their Font Awesome names. */
export const iconsDrawn = html => [...new Set([...html.matchAll(/\beye-icon-(fa-[a-z0-9-]+)/g)].map(m => m[1]))];

// Markdown is not parsed inside an HTML block, so what a model writes of it is converted here.
// An italic star opens before a word and closes after one, so "* item" is a list's bullet, not emphasis.
// Code is shown as written, with no marks made inside it. A link goes only to the web or to an address.
const INLINE_CODE = /(`+)([^`\n]+?)\1(?!`)/g;
const LINK = /\[([^\]\n]+)\]\(\s*((?:https?:\/\/|mailto:)[^\s)]+)\s*\)/g;
export const inlineMarks = s => {
    const code = [];
    const marked = icons(s.replace(INLINE_CODE, (_, ticks, text) => `\uE200${code.push(text.trim()) - 1}\uE201`))
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<i>$1</i>')
        .replace(/~~(?!\s)([^~\n]+?)(?<!\s)~~/g, '<s>$1</s>')
        .replace(LINK, (_, text, url) => `<a href="${url.replace(/"/g, '%22')}" target="_blank" rel="noopener">${text}</a>`);
    return quoteSafe(marked.replace(/\uE200(\d+)\uE201/g, (_, i) => `<code>${escapeHtml(code[i])}</code>`));
};

/** Callouts, as GitHub's Markdown has them, by the words a model writes for each: notice (or info), tip (or hint),
 *  important, warning (or alert) and caution (or danger). */
export const CALLOUTS = { notice: 'note', info: 'note', tip: 'tip', hint: 'tip', important: 'important',
    warning: 'warning', alert: 'warning', caution: 'caution', danger: 'caution' };
// In Markdown, > [!NOTE] is GitHub's own word, and means nothing else there.
const MD_CALLOUTS = { ...CALLOUTS, note: 'note' };

// A Markdown list item: its indent, its bullet or number, and its text. A number may run straight into a word or an
// emphasis mark, as a model writes 1.**Bold** (by then <b>), but never into a digit, so 3.5 kg stays text.
const ITEM = /^([ \t]*)([-*+•](?=[ \t])|\d{1,9}[.)](?=[ \t*_<\p{L}]))[ \t]*(.*)$/u;
const HEADING = /^[ \t]*(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^[ \t]*>[ \t]?(.*)$/;
const CALLOUT = /^\[!(\w+)\][+-]?[ \t]*(.*)$/;
const TABLE_RULE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
/** A Markdown table: its head, the rule under it that says how each column is aligned, and its rows. */
function table(head, rule, rows) {
    const align = cells(rule).map(c => c.endsWith(':') ? (c.startsWith(':') ? 'center' : 'right') : c.startsWith(':') ? 'left' : '');
    const row = (tag, line) => `<tr>${cells(line).map((cell, i) => `<${tag}${align[i] ? ` style="text-align:${align[i]}"` : ''}>${cell}</${tag}>`).join('')}</tr>`;
    return `<table><thead>${row('th', head)}</thead><tbody>${rows.map(line => row('td', line)).join('')}</tbody></table>`;
}
/** A Markdown quote, or GitHub's callout if it opens with one, as > [!WARNING]: a box with its word as its label. */
function quote(text) {
    const [first, ...rest] = text.split('\n');
    const callout = first.match(CALLOUT);
    const level = callout && Object.hasOwn(MD_CALLOUTS, callout[1].toLowerCase()) && MD_CALLOUTS[callout[1].toLowerCase()];
    if (!level) return `<blockquote>${lines(text)}</blockquote>`;
    const word = callout[2] || callout[1][0].toUpperCase() + callout[1].slice(1).toLowerCase();
    return `<span class="eye-callout eye-callout-${level}"><span class="eye-callout-label"><span>${word}</span></span>${span('eye-callout-text', lines(rest.join('\n')))}</span>`;
}
/** Text in lines, as HTML: a Markdown list is a list, nested by its indent, and any other line ends in a break.
 *  Headings, rules, quotes, GitHub's callouts and tables are drawn as Markdown draws them. */
// The parts of HTML tables and lists, between which a line break is only layout: as a <br> it would be put outside.
const HTML_PARTS = /\s*\r?\n\s*(?=<\/?(?:table|caption|thead|tbody|tfoot|tr|th|td|colgroup|col|ul|ol|li|dl|dt|dd)\b)|(<\/?(?:table|caption|thead|tbody|tfoot|tr|th|td|colgroup|col|ul|ol|li|dl|dt|dd)\b[^>]*>)\s*\r?\n\s*/gi;
export function lines(text) {
    text = text.replace(HTML_PARTS, (_, tag) => tag ?? '');
    let html = '';
    let plain = false;
    const open = [];
    const closeTo = indent => { while (open.length && open.at(-1).indent > indent) html += `</li></${open.pop().tag}>`; };
    const all = text.split(/\r?\n/);
    // A block stands on lines of its own, so the blank lines around it are not breaks as well.
    let afterBlock = false;
    const block = made => { closeTo(-1); html = html.replace(/(?:<br>)+$/, '') + made; plain = false; afterBlock = true; };
    for (let i = 0; i < all.length; i++) {
        const line = all[i];
        if (afterBlock && !line.trim()) continue;
        afterBlock = false;
        const heading = line.match(HEADING);
        if (heading) { block(`<h${heading[1].length}>${heading[2]}</h${heading[1].length}>`); continue; }
        if (RULE.test(line)) { block('<hr>'); continue; }
        if (QUOTE.test(line)) {
            const quoted = [];
            for (; i < all.length && QUOTE.test(all[i]); i++) quoted.push(all[i].match(QUOTE)[1]);
            i--;
            block(quote(quoted.join('\n')));
            continue;
        }
        if (line.includes('|') && TABLE_RULE.test(all[i + 1] ?? '') && all[i + 1].includes('-')) {
            const rule = all[i + 1];
            const rows = [];
            for (i += 2; i < all.length && all[i].includes('|') && all[i].trim(); i++) rows.push(all[i]);
            i--;
            block(table(line, rule, rows));
            continue;
        }
        const item = line.match(ITEM);
        if (!item) {
            closeTo(-1);
            html += (plain ? '<br>' : '') + line;
            plain = true;
            continue;
        }
        const indent = item[1].replace(/\t/g, '    ').length;
        const tag = /\d/.test(item[2]) ? 'ol' : 'ul';
        closeTo(indent);
        const top = open.at(-1);
        const number = parseInt(item[2], 10);
        if (top?.indent === indent && top.tag === tag) {
            // A list whose second number is one less than its first counts down, as a ranking read from the bottom.
            if (tag === 'ol' && top.items === 1 && number === top.number - 1) html = `${html.slice(0, top.at)} reversed${html.slice(top.at)}`;
            Object.assign(top, { number, items: top.items + 1 });
            html += '</li><li>';
        } else {
            if (top?.indent === indent) html += `</li></${open.pop().tag}>`;
            html += `<${tag}`;
            open.push({ tag, indent, at: html.length, number, items: 1 });
            html += `${tag === 'ol' && number !== 1 ? ` start="${number}"` : ''}><li>`;
        }
        html += item[3];
        plain = false;
    }
    closeTo(-1);
    return html;
}

export const span = (cls, text) => text ? `<span class="${cls}">${text}</span>` : '';
const unescapeCss = css => css
    .replace(/\\([\da-f]{1,6})\s?/gi, (_, hex) => CODE(parseInt(hex, 16)))
    .replace(/\\(.)/g, '$1');
let outside = false;
/** Set before each message is drawn, from SillyTavern's own rule for outside media in this chat. @param {boolean} on */
export const allowOutsideImages = on => { outside = on; };
/**
 * CSS with any image from another site taken out, unless outside media is allowed: an image written into the
 * message (data:) or a path from this site's root is kept. SillyTavern's "forbid external media" looks only at
 * img and video tags, never at CSS, so this stands in for it. CSS escapes are decoded first, so \75rl( is seen as
 * url(, and a url may run unclosed to the end, as CSS allows.
 */
const ownImages = css => outside ? css : unescapeCss(css)
    .replace(/(?:-webkit-)?image-set\((?:[^()]|\([^()]*\))*\)?/gi, 'none')
    .replace(/url\(\s*(['"]?)(.*?)(?:\1\s*\)|$)/gi, (whole, quote, target) =>
        /^(?:data:|\/(?![/\\]))/i.test(target.trim()) ? whole : 'none');

// A declaration runs to a semicolon that is not in quotes, brackets or a comment.
const DECLARATION = /(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:"[^"]*"|'[^']*'|\([^()]*\)|[^()"'])*\)|\/\*[\s\S]*?\*\/|[^;])+/g;
/** Inline CSS as its declarations, as written, in order. */
export const declarations = css => (css.match(DECLARATION) ?? []).map(one => one.trim()).filter(Boolean);
const splitDeclaration = one => one.replace(/\/\*[\s\S]*?\*\//g, '').match(/^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$/);
const sets = property => one => splitDeclaration(one)?.[1].toLowerCase() === property;
/** The value inline CSS gives a property, the later one winning, or undefined. */
export const cssValue = (css, property) => splitDeclaration(declarations(css).findLast(sets(property)) ?? '')?.[2];
/** Inline CSS with one property set where it stands, or at the end; without a value, cleared. The rest is as written. */
export function withCss(css, property, value) {
    const all = declarations(css);
    if (!value) return all.filter(one => !sets(property)(one)).join(';');
    const at = all.findLastIndex(sets(property));
    all[at < 0 ? all.length : at] = `${property}:${value}`;
    return all.join(';');
}

/** Puts CSS on the first tag of some drawn HTML. It is escaped, so CSS the model wrote cannot end the attribute, and kept on one line. */
// The CSS is read once, as the browser would read the attribute, then every & is escaped, so what is checked is
// what the browser sees.
const CODE = code => code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
const attributeText = s => s.replace(/&(?:(lt|gt|amp|quot|apos);|#(\d+);?|#x([\da-f]+);?)/gi,
    (_, name, dec, hex) => name ? REFERENCES[name.toLowerCase()] : CODE(dec ? parseInt(dec, 10) : parseInt(hex, 16)));
export function withStyle(html, ...css) {
    const all = css.filter(Boolean).map(c => ownImages(attributeText(c).trim().replace(/\s+/g, ' '))).join(';');
    return all ? html.replace('>', () => ` style="${escapeHtml(all.replace(/&/g, '&amp;'))}">`) : html;
}

/**
 * SillyTavern wraps each pair of quote marks on a line in <q>. A whole conversation is one line, so a
 * stray quote in one bubble would pair with one in another and wrap across both. Quote marks in the
 * text of an object are written as character references, which that step does not see. Tags are left alone.
 */
// A tag is skipped whole, a ">" inside one of its quoted values included.
export const quoteSafe = html => html.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>|["\u201C\u201D\u00AB\u00BB\u300C\u300D\u300E\u300F\uFF02]/g,
    m => m.length > 1 ? m : `&#${m.codePointAt(0)};`);

const OPEN_TAG = /<([a-z][\w-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const COLOUR_OR_STYLE = /\s(?:style|colou?r)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
/** HTML with its colours drawn: a model writes <span color="red">, which HTML does not read, so the colour is put
 *  in its style, at the end of the tag, built apart, since a quoted value may itself hold a ">". */
export const htmlColours = raw => raw.replace(OPEN_TAG, (whole, name, rawAttrs) => {
    const a = parseAttrs(rawAttrs);
    const colour = safeColour(a.color ?? a.colour ?? '');
    if (!colour) return whole;
    return `<${name}${rawAttrs.replace(COLOUR_OR_STYLE, '')}${withStyle('<x>', `color:${colour}`, a.style).slice(2, -1)}>`;
});
