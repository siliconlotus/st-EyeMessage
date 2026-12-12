// Faces: which typeface each kind of writing is set in, picked by the reader, and the Google Fonts any pick or
// style names, loaded when one is used. Nothing is fetched from Google until then: every default is a system face.

/**
 * The faces suggested in the panel, in the families a reader browses by. A face may be in several families.
 * `size` scales the face wherever it is used (a Google face is loaded with that size-adjust), for one whose
 * letters run small or large beside its neighbours; it was measured against the face it replaces. `leading` is
 * the line spacing it needs where it is picked, for long loops that would cross the line above.
 */
export const LIBRARY = [
    // Handwriting
    { name: 'Caveat', families: ['Handwriting'] },
    { name: 'Shadows Into Light', families: ['Handwriting'] },
    { name: 'Indie Flower', families: ['Handwriting'] },
    { name: 'Patrick Hand', families: ['Handwriting'] },
    { name: 'Homemade Apple', families: ['Handwriting', 'Cursive'] },
    { name: 'Gloria Hallelujah', families: ['Handwriting'] },
    { name: 'Reenie Beanie', families: ['Handwriting'] },
    { name: 'Nothing You Could Do', families: ['Handwriting', 'Cursive'] },
    { name: 'Rock Salt', families: ['Handwriting'] },
    { name: 'Cedarville Cursive', families: ['Handwriting', 'Cursive'] },
    { name: 'Hachi Maru Pop', families: ['Handwriting'] },
    { name: 'Architects Daughter', families: ['Handwriting'] },
    { name: 'Mynerve', families: ['Handwriting'] },
    { name: 'The Girl Next Door', families: ['Handwriting'] },
    // Copperplate: joined hands for a whole letter, and signatures.
    { name: 'Mrs Saint Delafield', families: ['Handwriting', 'Cursive', 'Script'], size: 1.25, leading: 2.1 },
    { name: 'Herr Von Muellerhoff', families: ['Handwriting', 'Cursive', 'Script'], size: 1.05, leading: 2.1 },
    // Script
    { name: 'Monsieur La Doulaise', families: ['Script'], size: 1.25 },
    { name: 'Qwitcher Grypen', families: ['Script'], size: 1.5 },
    { name: 'Inspiration', families: ['Script'], size: 1.1 },
    { name: 'Birthstone Bounce', families: ['Script'], size: 0.8 },
    { name: 'Pinyon Script', families: ['Script'], size: 1.05 },
    { name: 'Corinthia', families: ['Script'], size: 1.35 },
    // Serif. Georgia is the system's, and is never fetched.
    { name: 'Georgia', families: ['Serif'] },
    { name: 'EB Garamond', families: ['Serif'] },
    { name: 'IM Fell English', families: ['Serif'] },
    { name: 'Sorts Mill Goudy', families: ['Serif'] },
    // Sans
    { name: 'Space Grotesk', families: ['Sans'] },
    { name: 'Oxanium', families: ['Sans', 'Tech'] },
    { name: 'Electrolize', families: ['Sans', 'Tech'] },
    { name: 'Saira Condensed', families: ['Sans'] },
    { name: 'Big Shoulders Display', families: ['Sans'] },
    // Mono: screens and tills
    { name: 'VT323', families: ['Mono', 'Pixel'], size: 1.3 },
    { name: 'Syne Mono', families: ['Mono', 'Typewriter'] },
    { name: 'Share Tech Mono', families: ['Mono', 'Tech'] },
    { name: 'JetBrains Mono', families: ['Mono', 'Typewriter'] },
    // Typewriter
    { name: 'Special Elite', families: ['Typewriter'] },
    { name: 'Courier Prime', families: ['Typewriter'] },
    { name: 'Cutive Mono', families: ['Typewriter'] },
    { name: 'IBM Plex Mono', families: ['Typewriter'] },
    { name: 'Space Mono', families: ['Typewriter'] },
    // Gothic
    { name: 'Grenze Gotisch', families: ['Gothic'], size: 1.2 },
    { name: 'UnifrakturMaguntia', families: ['Gothic'] },
    { name: 'Pirata One', families: ['Gothic'] },
    { name: 'Eater', families: ['Gothic'] },
    // Classical
    { name: 'Cinzel', families: ['Classical'] },
    { name: 'Cormorant SC', families: ['Classical'] },
    { name: 'Uncial Antiqua', families: ['Classical'] },
    { name: 'Metamorphous', families: ['Classical'] },
    { name: 'Amarante', families: ['Classical'] },
    // Tech
    { name: 'Audiowide', families: ['Tech'] },
    { name: 'Michroma', families: ['Tech'] },
    { name: 'Geo', families: ['Tech'], size: 1.2 },
    // Pixel
    { name: 'Press Start 2P', families: ['Pixel'], size: 0.7 },
    { name: 'Pixelify Sans', families: ['Pixel', 'Sans'] },
    { name: 'Bytesized', families: ['Pixel'], size: 1.6 },
    // Period
    { name: 'Rye', families: ['Period'] },
    { name: 'Limelight', families: ['Period'] },
    { name: 'Poiret One', families: ['Period'] },
];

export const FAMILIES = [...new Set(LIBRARY.flatMap(face => face.families))];

/**
 * What the reader can set a face for: the CSS variable it sets, the families its suggestions open on, and the
 * face it has when none is picked, which style.css also holds as --eye-default-<key>.
 */
export const SLOTS = [
    { key: 'hand', label: 'Handwriting', families: ['Handwriting'], fallback: 'Bradley Hand' },
    { key: 'cursive', label: 'Cursive', families: ['Cursive'], fallback: 'Segoe Script' },
    { key: 'signature', label: 'Signature', families: ['Script'], fallback: 'Snell Roundhand' },
    { key: 'printed', label: 'Printed', families: ['Serif'], fallback: 'Georgia' },
    { key: 'typed', label: 'Typewriter', families: ['Typewriter'], fallback: 'American Typewriter' },
    { key: 'till', label: 'Till', families: ['Mono'], fallback: 'the system monospace' },
    { key: 'screen', label: 'Screen', families: ['Sans', 'Mono', 'Serif'], fallback: 'Segoe UI' },
    { key: 'label', label: 'Screen labels', families: ['Gothic', 'Classical', 'Tech', 'Pixel', 'Period', 'Sans'], fallback: 'the screen\'s face' },
];

/** The library's faces in any of these families, each once, in library order. */
export const facesIn = families => LIBRARY.filter(face => face.families.some(family => families.includes(family)));

const byName = new Map(LIBRARY.map(face => [face.name.toLowerCase(), face]));
export const libraryFace = name => byName.get(String(name).trim().toLowerCase());

/** A typed face name, as CSS can hold it: letters, digits, spaces and hyphens, nothing that could end the value. */
export const cleanName = name => String(name ?? '').replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').trim();

/** The CSS a set of picks makes: each picked face before its slot's default, and its line spacing, or the usual. */
export function faceRules(picks = {}) {
    const rules = [];
    for (const { key } of SLOTS) {
        const name = cleanName(picks[key]);
        if (!name) continue;
        rules.push(`--eye-face-${key}: "${name}", var(--eye-default-${key});`);
        // Always set, so a face without spacing of its own does not keep the spacing of one under it.
        rules.push(`--eye-leading-${key}: ${libraryFace(name)?.leading ?? 'initial'};`);
    }
    return rules.length ? `:root { ${rules.join(' ')} }` : '';
}

// Names no request is made for: the generic families, and faces systems ship. Google answers some of these
// (Georgia, Helvetica Neue) with a face of its own, which would replace the reader's.
const LOCAL = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace',
    'ui-rounded', 'emoji', 'math', 'fangsong', 'casual', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', '-apple-system',
    'blinkmacsystemfont', 'georgia', 'iowan old style', 'palatino', 'palatino linotype', 'book antiqua', 'times', 'times new roman',
    'baskerville', 'didot', 'hoefler text', 'cambria', 'constantia', 'garamond', 'helvetica', 'helvetica neue', 'arial', 'verdana',
    'tahoma', 'trebuchet ms', 'segoe ui', 'gill sans', 'optima', 'futura', 'avenir', 'avenir next', 'lucida grande', 'calibri',
    'candara', 'corbel', 'impact', 'courier', 'courier new', 'american typewriter', 'rockwell', 'sf mono', 'menlo', 'monaco',
    'consolas', 'lucida console', 'bradley hand', 'segoe print', 'noteworthy', 'ink free', 'comic sans ms', 'chalkboard',
    'chalkboard se', 'marker felt', 'segoe script', 'snell roundhand', 'apple chancery', 'edwardian script itc', 'brush script mt', 'papyrus',
    'copperplate', 'trajan pro', 'font awesome 6 free', 'font awesome 6 brands']);
/** Whether a face is one to ask Google for: not a generic family or a face systems ship. */
export const isWebFace = name => Boolean(name) && !LOCAL.has(name.toLowerCase());

// The properties a style names a face in. Only the first face of a list is the one meant; the rest are fallbacks.
const FACE_PROPERTIES = new Set(['font-family', '--element-font', '--element-label-font']);
const ENTITIES = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>' };
const unescape = s => s.replace(/&(?:(quot|apos|amp|lt|gt)|#(\d+)|#x([\da-f]+));/gi,
    (_, name, dec, hex) => name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(dec ? +dec : parseInt(hex, 16)));
/** The faces the styles in some drawn HTML ask for first, to be fetched from Google. */
export function facesNamed(html) {
    const found = new Set();
    for (const [, css] of html.matchAll(/\sstyle="([^"]*)"/g)) {
        // An &amp; escaped twice, as a drawn style is, reads once more.
        for (const declaration of unescape(unescape(css)).split(';')) {
            const at = declaration.indexOf(':');
            if (at < 0 || !FACE_PROPERTIES.has(declaration.slice(0, at).trim().toLowerCase())) continue;
            const first = cleanName(declaration.slice(at + 1).split(',')[0].replace(/!important/i, ''));
            if (isWebFace(first)) found.add(first);
        }
    }
    return [...found];
}

const GOOGLE = 'https://fonts.googleapis.com/css2?';
const family = name => `family=${encodeURIComponent(name).replace(/%20/g, '+')}`;
/** Where Google serves a face: its regular and bold, which it narrows to the weights the face has. */
export const faceUrl = name => `${GOOGLE}${family(name)}:wght@400;700&display=swap`;
/** Where Google serves only the letters of each name, for showing the names in their own faces. */
export const previewUrl = names => `${GOOGLE}${names.map(family).join('&')}&text=${encodeURIComponent([...new Set(names.join(''))].join(''))}`;

/** A stylesheet from Google with each face the library sizes given that size, as size-adjust on each of its fonts. */
export const sizedFaces = css => css.replace(/@font-face\s*\{([^}]*)\}/g, (whole, body) => {
    const size = libraryFace(body.match(/font-family:\s*['"]?([^'";]+)/)?.[1] ?? '')?.size;
    return size ? `@font-face {\n  size-adjust: ${Math.round(size * 100)}%;${body}}` : whole;
});
/** The name a face is shown under in the panel, so its few preview letters never stand in for the face itself. */
export const previewName = name => `${name} EyeMessage preview`;
/** A preview stylesheet from Google, its faces renamed to their preview names. */
export const asPreview = css => css.replace(/font-family:\s*'([^']+)'/g, (_, name) => `font-family: '${previewName(name)}'`);
