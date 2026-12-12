// EyeMessage: draws message and object tags (<thread>, <sms>, <dm>, <chat>, <email>, <document>, <sign>, <screen>)
// as styled objects in chat. The tags themselves are listed in render.js.
// The chat file and the prompt keep the plain tags; only the display changes. The look lives in style.css.
import {
    renderArtifacts, expandShorthand, typedHandles, conversationsIn, commandToTag, splitCommands, collectContacts, namesIn, channelsIn, channelKey, mergeChatBlocks, wrapThreads, ANY_CHANNEL, normaliseName, autoHex, pickRules, youRule, lookRules, LOOK_COLOURS, KIND_ROWS, kindRules, classRules, appsIn, readIcon, iconRule,
    instructionFor, TAGS, TAG_LABELS,
} from './render.js';
import { allowOutsideImages, iconsDrawn } from './html.js';
import { setChatStyles, stylesInChat, stylesForReply } from './structure.js';
import { SLOTS, FAMILIES, facesIn, libraryFace, cleanName, faceRules, isWebFace, facesNamed, faceUrl, previewUrl, previewName, sizedFaces, asPreview } from './fonts.js';
import { emptyStore, complete, layerPicks, personaIn, learnHandle, forgetHandle, rememberNames, mergeStores, copyStore, takeLegacy, personOf, linkAlias, unlinkAlias } from './store.js';

const { messageFormatter, eventSource, eventTypes } = SillyTavern.getContext();
// SillyTavern's own rule for outside media in the open chat, which it does not put in the context. If it moves,
// images from other sites stay blocked.
const { isExternalMediaAllowed = () => false } = await import('../../../chats.js').catch(() => ({}));

// ---- Where things are remembered ----
// Colours, aliases, app icons, the user's accounts and whether the instructions are injected are kept with the chat, in its metadata.
// A character's chats can share one set instead; that set is kept in the extension's settings under the
// character, not in the card, so sharing a card does not carry it along. Saved styles, the element scale and the
// reader's faces, colours and the font CSS fetched for them are kept for all chats.

const CHAT_KEY = 'eyemessage';

/** What the open chat is, and which set applies to it. */
function scope() {
    const ctx = SillyTavern.getContext();
    const ext = ctx.extensionSettings.eyeMessage ??= {};
    ext.shared ??= {};
    ext.characters ??= {};
    if (!ctx.getCurrentChatId?.()) return { ctx, ext, kind: 'none', key: null, title: '' };
    const character = ctx.characters?.[ctx.characterId];
    const group = ctx.groupId ? ctx.groups?.find(g => g.id === ctx.groupId) : null;
    const key = ctx.groupId ? `group:${ctx.groupId}` : character?.avatar ? `character:${character.avatar}` : null;
    const title = group?.name ?? character?.name ?? '';
    return { ctx, ext, key, title, kind: key && ext.shared[key] ? 'character' : 'chat' };
}

/** The set that applies now, for reading. Reading never creates or saves anything. */
function store() {
    const s = scope();
    const found = s.kind === 'character' ? s.ext.characters[s.key] : s.kind === 'chat' ? s.ctx.chatMetadata[CHAT_KEY] : null;
    return found ? complete(found) : emptyStore();
}

/** Changes the set that applies now and saves it where it lives. Does nothing when no chat is open. */
function edit(change) {
    const s = scope();
    if (s.kind === 'none') return;
    if (s.kind === 'character') {
        change(complete(s.ext.characters[s.key] ??= emptyStore()));
        s.ctx.saveSettingsDebounced();
    } else {
        change(complete(s.ctx.chatMetadata[CHAT_KEY] ??= emptyStore()));
        s.ctx.saveMetadataDebounced();
    }
}

const personaName = () => SillyTavern.getContext().name1 || '';
/** The accounts of the persona being played, in the set that applies now. */
const mine = () => personaIn(store(), personaName());

/** The persona name and every handle it has sent as. A message from one of these is drawn as sent. */
const ownNames = () => new Set([personaName(), ...mine().accounts].filter(Boolean).map(normaliseName));

/**
 * Looks a typed name up among the names in this chat's messages, so "bob" is written "Bob".
 * When the character's chats share a set, names seen in its other chats count too.
 */
function knownNames() {
    const known = new Map(Object.entries(store().names));
    for (const message of SillyTavern.getContext().chat) {
        for (const name of namesIn(message?.mes)) if (!known.has(normaliseName(name))) known.set(normaliseName(name), name);
    }
    return name => known.get(normaliseName(name)) ?? null;
}

/**
 * What a typed line needs to know about the chat: the live chats seen so far, oldest first, the persona's
 * name, and the most recent conversation of each kind, which a line with no recipient answers.
 */
const chatInfo = () => {
    const { chat } = SillyTavern.getContext();
    const own = ownNames();
    return {
        channels: chat.flatMap(message => channelsIn(message?.mes)),
        userName: personaName(),
        last: Object.fromEntries(chat.flatMap(message => conversationsIn(message?.mes, own)).map(c => [c.kind, c])),
    };
};

/** Remembers the name the user posted under in a live chat: for that channel, and as the one last used. */
const learnChatName = (store, title, name) => {
    learnHandle(store, personaName(), channelKey(title), name);
    learnHandle(store, personaName(), ANY_CHANNEL, name);
};

/** Turns sharing on or off for the open chat's character. Nothing is lost either way. */
function setShared(on) {
    const s = scope();
    if (!s.key) return;
    if (on) {
        // The chat's set joins the character's.
        const shared = complete(s.ext.characters[s.key] ??= emptyStore());
        if (s.ctx.chatMetadata[CHAT_KEY]) mergeStores(shared, copyStore(s.ctx.chatMetadata[CHAT_KEY]));
        s.ext.shared[s.key] = true;
    } else {
        // The chat takes a copy of the character's set and keeps its own from here on.
        if (s.ext.characters[s.key]) s.ctx.chatMetadata[CHAT_KEY] = copyStore(s.ext.characters[s.key]);
        delete s.ext.shared[s.key];
        s.ctx.saveMetadataDebounced();
    }
    s.ctx.saveSettingsDebounced();
}

/** While a character's chats share a set, the names used in each chat are added to it. */
function collectNames() {
    if (scope().kind !== 'character') return;
    const names = SillyTavern.getContext().chat.flatMap(message => namesIn(message?.mes));
    if (names.some(name => normaliseName(name) && !store().names[normaliseName(name)])) edit(s => rememberNames(s, names));
}

/** Earlier versions kept one set for every chat. It is moved into the first chat opened, once. */
function moveLegacy() {
    const s = scope();
    if (s.kind === 'none') return;
    const old = takeLegacy(s.ext, personaName());
    if (!old) return;
    edit(current => mergeStores(current, old));
    s.ctx.saveSettingsDebounced();
}

// ---- Drawing. Registered first, so a fault further down cannot stop it. ----
// Saved styles are kept for every chat, in the extension's settings: any message may use one.
const savedStyles = () => scope().ext.styles ?? '';
// How big the drawn elements are. SillyTavern's own font scale moves the whole chat; this moves only these,
// for a display where they come out small beside text that reads fine.
const SCALE = { min: 0.6, max: 2, step: 0.05, default: 1 };
const elementScale = () => Math.min(SCALE.max, Math.max(SCALE.min, Number(scope().ext.scale) || SCALE.default));
/** The Author's Notes in effect: the chat's own and its character's. */
function authorsNotes() {
    const ctx = SillyTavern.getContext();
    const avatar = ctx.characters?.[ctx.characterId]?.avatar?.replace(/\.[^.]*$/, '');
    return [ctx.chatMetadata?.note_prompt, ...(ctx.extensionSettings.note?.chara ?? []).filter(note => avatar && note.name === avatar).map(note => note.prompt)]
        .filter(Boolean);
}

// The saved styles, then those defined by <styles> anywhere in the open chat, for any message to use. Read again
// when the chat, its length, a message or the saved styles change.
let stylesRead = '';
function readChatStyles() {
    const { chatId, chat = [] } = SillyTavern.getContext();
    const saved = savedStyles();
    const key = `${chatId}:${chat.length}:${saved}`;
    if (key === stylesRead) return;
    stylesRead = key;
    setChatStyles(stylesInChat(chat, saved));
}
for (const event of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED', 'MESSAGE_UPDATED']) {
    if (eventTypes[event]) eventSource.on(eventTypes[event], () => { stylesRead = ''; });
}
if (!messageFormatter) {
    console.warn('[EyeMessage] This SillyTavern has no messageFormatter hook; tags will not be drawn.');
} else {
    // After the user's regex scripts, before Markdown and the sanitiser.
    messageFormatter.addHook(
        (mes, ctx) => {
            if (ctx.isReasoning) return mes;
            allowOutsideImages(isExternalMediaAllowed());
            readChatStyles();
            const drawn = renderArtifacts(mes, ownNames(), personaName());
            addIcons(iconsDrawn(drawn));
            facesNamed(drawn).forEach(loadFace);
            return drawn;
        },
        { stage: messageFormatter.stage.AFTER_REGEX },
    );
}

// Typed shorthand ("text Bob: running late") becomes a tag before the message is drawn or sent to the model.
eventSource.on(eventTypes.MESSAGE_SENT, async (id) => {
    const { chat, saveChat } = SillyTavern.getContext();
    const message = chat[id];
    if (!message?.is_user || typeof message.mes !== 'string') return;
    const canon = knownNames();
    // A handle typed once ("dm Dave on Chatter as @alice: ...") is remembered as one of the user's accounts.
    const info = chatInfo();
    const typed = typedHandles(message.mes, canon, info);
    if (typed.length) {
        edit(s => typed.forEach(({ app, handle }) => {
            learnHandle(s, personaName(), app, handle);
            if (app.startsWith('#')) learnHandle(s, personaName(), ANY_CHANNEL, handle);
        }));
    }
    const expanded = expandShorthand(message.mes, mine().handles, canon, info);

    if (expanded !== message.mes) {
        message.mes = expanded;
        // MESSAGE_SENT fires after SillyTavern's own save, so save the rewritten text too.
        await saveChat?.();
    }
    collectNames();
});
eventSource.on(eventTypes.MESSAGE_RECEIVED, collectNames);

// ---- Telling the model about the tags ----
// The text goes into the main prompt, in the system section, and is the same every turn.
const IN_PROMPT = 0; // extension_prompt_types.IN_PROMPT in SillyTavern's script.js
function setInstruction(type) {
    const { setExtensionPrompt, substituteParams } = SillyTavern.getContext();
    const { inject, tags, hud } = store();
    const taught = TAGS.filter(tag => tags[tag] ?? true);
    const styles = [...stylesForReply(SillyTavern.getContext().chat ?? [], type, savedStyles(), authorsNotes()).keys()];
    setExtensionPrompt('eyemessage', inject ? substituteParams(instructionFor(taught, { hud, styles })) : '', IN_PROMPT, 0);
}
// SillyTavern clears extension prompts when the chat changes, so it is set again then and before each generation.
eventSource.on(eventTypes.GENERATION_STARTED, setInstruction);

// ---- Slash commands ----
// /sms, /dm and /email write the tag into the message box, after whatever is already there, so a turn
// can hold prose and several messages. Nothing is sent until the user sends it.

function registerCommands() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, SlashCommandNamedArgument, ARGUMENT_TYPE } = SillyTavern.getContext();
    const text = (description) => SlashCommandArgument.fromProps({ description, typeList: [ARGUMENT_TYPE.STRING], isRequired: true });
    const named = (name, description) => SlashCommandNamedArgument.fromProps({ name, description, typeList: [ARGUMENT_TYPE.STRING] });

    const run = (kind) => (args, value) => {
        const canon = knownNames();
        const info = chatInfo();
        const raw = Array.isArray(value) ? value.join(' ') : String(value ?? '');
        // Several commands written one per line arrive as one; each line becomes its own tag.
        const tags = [];
        for (const command of splitCommands(kind, raw, args)) {
            const tag = commandToTag(command.kind, command.text, command.named, mine().handles, canon, info);
            if (!tag) {
                globalThis.toastr?.warning(`/eye-${command.kind} is missing something: see its help.`, 'EyeMessage');
                continue;
            }
            // A name given with as= is remembered, like the typed "as": per app for a direct message, per channel for a chat.
            if (command.named.as && command.kind === 'dm') {
                const app = normaliseName(tag.match(/ app="([^"]*)"/)?.[1] ?? '');
                edit(s => learnHandle(s, personaName(), app, command.named.as));
            } else if (command.named.as && tag.startsWith('<chat')) {
                const title = tag.match(/^<chat (?:title|channel)="([^"]*)"/)?.[1] ?? '';
                edit(s => learnChatName(s, title, command.named.as));
            }
            tags.push(tag);
            // A command with no recipient on a later line answers this one.
            Object.assign(info.last, Object.fromEntries(conversationsIn(tag, ownNames()).map(c => [c.kind, c])));
        }
        if (!tags.length) return '';

        const written = wrapThreads(mergeChatBlocks(tags.join('\n')));
        const box = /** @type {HTMLTextAreaElement} */ (document.getElementById('send_textarea'));
        if (box) {
            box.value = box.value.trim() ? `${box.value.replace(/\s+$/, '')}\n${written}` : written;
            box.dispatchEvent(new Event('input', { bubbles: true }));
            box.focus();
        }
        return written;
    };

    const REPLY_HELP = 'The first word is read as the recipient when it is a name already in the chat\'s messages, starts with a capital letter or @, or is in quotes. '
        + 'Otherwise the whole text is a reply to the most recent conversation of this kind; with none to answer, the first word is the recipient.';
    const time = named('time', 'when it was sent, e.g. 10:29PM or 22:29');
    const as = named('as', 'the name you post under; remembered once given');
    // [kind, short names, unnamed arguments, named arguments, what it does, examples]
    const commands = [
        ['sms', ['sms', 'text', 'eye-text'], [text('recipient, then the message; or only the message, to reply to the last text')], [time, named('to', 'recipient, when the first word would not be read as one')],
            `Writes a phone text into the message box. ${REPLY_HELP}`,
            ['/sms Bob I\'m gonna be late', '/text "Carol Jones" see you at 9?', '/sms time=10:29PM Bob hey', '/sms on my way', '/sms to=bob hey']],
        ['dm', ['dm'], [text('app, then recipient(s) separated by commas, then the message; or only the message, to reply to the last direct message')],
            [named('as', 'your handle on this app; remembered once given'), time, named('app', 'app, when the name has spaces'), named('to', 'recipient(s), when the word after the app would not be read as one')],
            `Writes a direct message inside an app into the message box. Several recipients make a group thread. ${REPLY_HELP}`,
            ['/dm chatter @Dave_88 on my way', '/dm chatter @Dave_88,@Erin anyone free tonight', '/dm as=@alice chatter @Dave_88 on my way', '/dm the cafe']],
        ['email', ['email'], [text('recipient, then the message; or only the message, to reply to the last email')], [named('subject', 'subject line'), time, named('to', 'recipient, when the first word would not be read as one')],
            `Writes an email into the message box. ${REPLY_HELP}`,
            ['/email subject="Invoice" Frank see attached', '/email thanks, got it']],
        ['chat', [], [text('the message')], [as, named('title', 'the channel; left out, it is the live chat most recently seen')],
            'Writes a line you post in a live chat into the message box.',
            ['/eye-chat anyone on tonight?', '/eye-chat as=Ace anyone on tonight?', '/eye-chat title="Guild Hall" selling ore']],
        ['party', ['p'], [text('the message')], [as], 'Writes a line in party chat into the message box.', ['/p ready when you are']],
        ['guild', ['g'], [text('the message')], [as], 'Writes a line in guild chat into the message box.', ['/g anyone up for the cellar?']],
        ['yell', ['y'], [text('the message')], [as], 'Writes a line you yell to everyone nearby into the message box.', ['/y selling ore, cheap']],
        ['whisper', ['w'], [text('who to, then the message')], [as], 'Writes a private whisper to one player into the message box.', ['/w Bob hey']],
        ['reply', ['r'], [text('the message')], [as], 'Writes a reply to the last whisper into the message box.', ['/r on my way']],
    ];
    for (const [kind, shortNames, unnamedArgumentList, namedArgumentList, summary, examples] of commands) {
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            // Every command is /eye-<kind>, so typing "/eye" lists them all.
            name: `eye-${kind}`,
            // A short name is only taken when nothing else has it.
            aliases: shortNames.filter(short => !Object.hasOwn(SlashCommandParser.commands ?? {}, short)),
            callback: run(kind),
            // Quotes are kept so a quoted recipient ("Carol Jones") can be told from the message.
            rawQuotes: true,
            unnamedArgumentList,
            namedArgumentList,
            returns: 'the tag or tags that were written',
            helpString: `<div>${summary} It is not sent until you send it, so you can add prose or more messages.</div>`
                + `<div><strong>Examples:</strong><ul>${examples.map(e => `<li><pre><code class="language-stscript">${e}</code></pre></li>`).join('')}</ul></div>`,
        }));
    }
}

// ---- Contact colours, aliases and app icons ----

/** The character an icon is drawn with, or "" for a Font Awesome name that SillyTavern's icons do not have. */
function glyphOf(icon) {
    if (!icon.startsWith('fa-')) return icon;
    const probe = el('i', { className: icon });
    document.body.append(probe);
    const content = getComputedStyle(probe, '::before').content;
    probe.remove();
    return content.match(/^"(.+)"$/)?.[1] ?? '';
}

// The icons drawn in messages, each with a rule that gives its mark the icon's character: SillyTavern prefixes a
// message's classes, so Font Awesome's own rules never reach an icon in one. An unknown name gets no rule and
// draws nothing.
const iconsKnown = new Set();
function addIcons(names) {
    const fresh = names.filter(name => !iconsKnown.has(name));
    if (!fresh.length) return;
    fresh.forEach(name => iconsKnown.add(name));
    sheet('eyemessage-icons').textContent += fresh.map(name => glyphOf(name) && `.custom-eye-icon-${name}::before { content: ${JSON.stringify(glyphOf(name))}; }\n`).join('');
}

/** The extension's own <style> element with this id, made the first time it is asked for. */
function sheet(id) {
    return document.getElementById(id) ?? document.head.appendChild(Object.assign(document.createElement('style'), { id }));
}

// ---- Faces ----
// Faces and colours come in two levels: the reader's for every chat, in the extension's settings, and this
// chat's own (its character's, while shared), in its set, which win field by field. The panel edits one level.
let level = 'every';
const everyPicks = () => scope().ext;
const levelPicks = () => level === 'chat' ? store() : everyPicks();
const drawnPicks = () => layerPicks(everyPicks(), store());
/** Changes the level being edited, saves it where it lives, and draws the change. */
function setPicks(change) {
    if (level === 'chat') edit(change);
    else { change(everyPicks()); SillyTavern.getContext().saveSettingsDebounced(); }
    applyPicks();
}
/** Sets or clears one field of a level's picks, dropping a kind once it holds nothing. */
function setPick(picks, group, key, value, field) {
    const fields = picks[group] ??= {};
    const target = field ? fields[key] ??= {} : fields;
    const name = field ?? key;
    if (value) target[name] = value; else delete target[name];
    if (field && !Object.keys(target).length) delete fields[key];
}
/** Fetches the faces drawn in the open chat. */
const loadPickedFaces = () => {
    const { fonts, kinds, defaults } = drawnPicks();
    [...Object.values(fonts), ...Object.values(kinds).map(pick => pick.face), ...Object.values(defaults ?? {}).map(values => values?.font)]
        .forEach(name => loadFace(cleanName(name)));
};
// Google's CSS for each face is kept in the settings, by name, so a reload does not ask Google again; the font
// files it names are kept by the browser. It is asked again after a month, for any change, and a face not used
// for a month is forgotten. A name Google does not have, a system face, gets an error and nothing loads, so the
// face's fallbacks are used.
const MONTH = 30 * 24 * 60 * 60 * 1000;
const keptFaces = () => scope().ext.faceCss ??= {};
const forgetOldFaces = () => {
    for (const [name, kept] of Object.entries(keptFaces())) if (!(Date.now() - kept.at < MONTH)) delete keptFaces()[name];
};
const facesAsked = new Set();
async function loadFace(name) {
    if (!isWebFace(name) || facesAsked.has(name)) return;
    facesAsked.add(name);
    // Appended, not added to the text: faces arriving together would each write over the other.
    const add = css => sheet('eyemessage-faces').append(`${sizedFaces(css)}\n`);
    const kept = keptFaces()[name];
    if (kept && Date.now() - kept.at < MONTH) return add(kept.css);
    try {
        const response = await fetch(faceUrl(name));
        if (!response.ok) return;
        const css = await response.text();
        keptFaces()[name] = { css, at: Date.now() };
        SillyTavern.getContext().saveSettingsDebounced();
        add(css);
    } catch (error) {
        // Offline: an old copy still serves, if the browser has its files.
        if (kept) add(kept.css);
        else console.warn(`[EyeMessage] Could not load ${name} from Google Fonts; its fallbacks are used.`, error);
    }
}
// The panel shows each suggested face's name in that face, from only the letters of the names.
const previewsAsked = new Set();
async function loadPreviews(names) {
    const fresh = names.filter(name => isWebFace(name) && !previewsAsked.has(name));
    if (!fresh.length) return;
    fresh.forEach(name => previewsAsked.add(name));
    try {
        const response = await fetch(previewUrl(fresh));
        if (response.ok) sheet('eyemessage-previews').append(`${asPreview(sizedFaces(await response.text()))}\n`);
    } catch (error) {
        console.warn('[EyeMessage] Could not load the face previews from Google Fonts.', error);
    }
}

/** Writes the picked colours, icons and faces as CSS. Messages already on screen pick them up without redrawing. */
function applyPicks() {
    sheet('eyemessage-colours').textContent = [
        `:root { --eyemessage-scale: ${elementScale()}; }`,
        // The old panel's kinds, then each class's values, which come later so they win for the same class.
        ...(({ fonts, looks, kinds, defaults }) => [faceRules(fonts), lookRules(looks), ...kindRules(kinds), ...classRules(defaults)])(drawnPicks()),
        youRule(store().you),
        ...pickRules(store()),
        ...Object.entries(store().icons).map(([key, saved]) => {
            const icon = readIcon(saved);
            return iconRule(key, glyphOf(icon), icon.startsWith('fa-'));
        }),
    ].join('\n');
}

/**
 * Everyone else with a colour in this chat's tags: those with a picked one, then the most frequent, then the
 * latest. A person's aliases are counted with them; `aliases` is each one's name by its key.
 */
function contactsInChat() {
    const found = new Map();
    const own = ownNames();
    const current = store();
    const contact = key => found.get(key) ?? found.set(key, { key, name: current.names[key] ?? key, count: 0, at: -1, sender: false, aliases: new Map() }).get(key);
    for (const [at, message] of SillyTavern.getContext().chat.entries()) {
        for (const { name, kind } of collectContacts(message?.mes)) {
            const key = normaliseName(name);
            if (!key || own.has(key)) continue;
            const person = personOf(current, key);
            const entry = contact(person);
            if (key === person && !entry.seen) Object.assign(entry, { name, seen: true });
            if (key !== person && !entry.aliases.has(key)) entry.aliases.set(key, name);
            entry.count++;
            entry.at = at;
            entry.sender ||= kind === 'sender';
        }
    }
    // Colours and aliases for names that are not in this chat.
    for (const key of Object.keys(current.colors)) if (personOf(current, key) === key) contact(key);
    for (const [key, person] of Object.entries(current.aliases)) {
        const { aliases } = contact(person);
        if (!aliases.has(key)) aliases.set(key, current.names[key] ?? key);
    }
    const picked = entry => Number(Object.hasOwn(current.colors, entry.key));
    return [...found.values()].sort((a, b) => picked(b) - picked(a) || b.count - a.count || b.at - a.at);
}

const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
};

/**
 * @param {(change: (s: object) => void) => void} relist Changes the set and draws the list again.
 * @param {(typed: string) => string|null} find The key of the listed contact with this name.
 */
function contactRow(contact, list, relist, find) {
    const saved = store().colors[contact.key];
    const picker = el('input', { type: 'color', value: saved ?? autoHex(contact.key), title: 'Pick a colour' });
    const reset = el('div', { className: 'menu_button', textContent: 'Auto', title: 'Go back to the automatic colour' });
    reset.hidden = !saved;
    const change = (hex) => {
        edit((s) => { if (hex) s.colors[contact.key] = hex; else delete s.colors[contact.key]; });
        picker.value = hex ?? autoHex(contact.key);
        reset.hidden = !hex;
        applyPicks();
    };
    picker.addEventListener('input', () => change(picker.value));
    reset.addEventListener('click', () => change(null));

    const same = el('input', { type: 'text', className: 'text_pole eyemessage-same', placeholder: 'Same person as…', hidden: true });
    same.setAttribute('list', 'eyemessage-people');
    same.addEventListener('change', () => {
        const typed = same.value.trim();
        const main = find(typed);
        if (main && main !== contact.key) relist(s => linkAlias(s, contact.key, main));
        else if (typed) globalThis.toastr?.warning(main ? 'That is the same row.' : `No one called ${typed} is in the list.`, 'EyeMessage');
    });
    // Some browsers report a suggestion that was picked as input only, until the box is left.
    same.addEventListener('input', (event) => {
        const picked = !event.inputType || event.inputType === 'insertReplacementText';
        if (picked && find(same.value.trim())) same.dispatchEvent(new Event('change'));
    });
    const link = el('div', { className: 'menu_button fa-solid fa-link', title: 'This is the same person as another in the list' });
    link.addEventListener('click', () => { same.hidden = !same.hidden; if (!same.hidden) same.focus(); });

    list.append(el('div', { className: 'eyemessage-row' },
        picker,
        el('span', { className: 'eyemessage-name', textContent: contact.name }),
        el('span', { className: 'eyemessage-count', textContent: contact.count ? `×${contact.count}` : 'not in this chat' }),
        reset,
        link,
    ), same);
    if (!contact.aliases.size) return;
    list.append(el('div', { className: 'eyemessage-aliases' }, ...[...contact.aliases].map(([key, name]) => {
        const part = el('button', { type: 'button', textContent: '✕', title: `${name} is someone else` });
        part.addEventListener('click', () => relist(s => unlinkAlias(s, key)));
        return el('span', {}, name, part);
    })));
}

/** The colour of the user's own bubbles, kept with the chat's other colours. */
function youRow() {
    const blue = '#1e66b8'; // hsl(212 72% 42%), the built-in bubble in style.css
    const picker = el('input', { type: 'color', value: store().you ?? blue, title: 'Pick a colour for your bubbles' });
    const reset = el('div', { className: 'menu_button', textContent: 'Auto', title: 'Go back to blue', hidden: !store().you });
    const change = (hex) => {
        edit((s) => { if (hex) s.you = hex; else delete s.you; });
        picker.value = hex ?? blue;
        reset.hidden = !hex;
        applyPicks();
    };
    picker.addEventListener('input', () => change(picker.value));
    reset.addEventListener('click', () => change(null));
    return el('div', { className: 'eyemessage-list' }, el('div', { className: 'eyemessage-row' },
        // Named as the chat's own persona; a set shared by a character's chats may be seen as anyone, so {{user}}.
        picker, el('span', { className: 'eyemessage-name', textContent: scope().kind === 'chat' && personaName() || '{{user}}' }),
        el('span', { className: 'eyemessage-count' }), reset));
}

/** Every app named in this chat's conversations, most used first, then those with an icon that are not in it. */
function appsToList() {
    const found = new Map();
    for (const message of SillyTavern.getContext().chat) {
        for (const name of appsIn(message?.mes)) {
            const key = normaliseName(name);
            if (!key) continue;
            const entry = found.get(key) ?? { key, name, count: 0 };
            entry.count++;
            found.set(key, entry);
        }
    }
    const elsewhere = Object.keys(store().icons).filter(key => !found.has(key)).map(key => ({ key, name: key, count: 0 }));
    return [...[...found.values()].sort((a, b) => b.count - a.count), ...elsewhere];
}

function appRow(app, list) {
    const input = el('input', {
        type: 'text', className: 'text_pole eyemessage-icon-box', placeholder: 'emoji or fa-name',
        title: 'An emoji, or a Font Awesome name such as fa-camera or fa-instagram. Empty for the dot.',
    });
    const preview = el('span', { className: 'eyemessage-icon' });
    const pick = el('div', { className: 'menu_button fa-solid fa-icons', title: 'Pick from SillyTavern\'s icons' });
    const show = () => {
        const icon = readIcon(store().icons[app.key]);
        input.value = icon;
        preview.className = icon.startsWith('fa-') ? `eyemessage-icon eyemessage-fa ${icon}` : 'eyemessage-icon';
        preview.textContent = icon.startsWith('fa-') ? '' : icon;
    };
    const change = (typed) => {
        const icon = readIcon(typed);
        if (icon && !glyphOf(icon)) {
            globalThis.toastr?.warning(`SillyTavern has no icon called ${icon}.`, 'EyeMessage');
        } else {
            edit((s) => { if (icon) s.icons[app.key] = icon; else delete s.icons[app.key]; });
            applyPicks();
        }
        show();
    };
    input.addEventListener('change', () => change(input.value));
    pick.addEventListener('click', async () => {
        // Imported when used, so that a SillyTavern without it only loses this button.
        const { showFontAwesomePicker } = await import('../../../utils.js');
        const picked = await showFontAwesomePicker();
        if (picked !== null) change(picked);
    });
    show();
    list.append(el('div', { className: 'eyemessage-row' },
        preview,
        el('span', { className: 'eyemessage-name', textContent: app.name }),
        el('span', { className: 'eyemessage-count', textContent: `×${app.count}`, title: 'Conversations in this chat' }),
        input,
        pick,
    ));
}

/** Throwaway live-chat handles would swamp the list, so only the most frequent are shown. */
const CHAT_NAMES_SHOWN = 20;
/** A long chat has dozens of contacts, most of them seen once. The rest of a group is folded under these. */
const ROWS_SHOWN = 8;

function fillPanel(body) {
    const { accounts, handles } = mine();
    const contacts = contactsInChat();
    const inChat = contacts.filter(c => c.count);
    const groups = [
        ['Message senders', inChat.filter(c => c.sender)],
        ['Live chat names', inChat.filter(c => !c.sender).slice(0, CHAT_NAMES_SHOWN)],
        ['Not in this chat', contacts.filter(c => !c.count)],
    ].filter(([, listed]) => listed.length);
    const listed = groups.flatMap(([, group]) => group);
    const find = typed => listed.find(c => c.key === normaliseName(typed) || c.aliases.has(normaliseName(typed)))?.key ?? null;
    const relist = (change) => { edit(change); applyPicks(); fillPanel(body); };
    // A fold that was open stays open when the list is drawn again.
    const open = new Set([...body.querySelectorAll('details[open]')].map(fold => fold.dataset.group));

    body.replaceChildren(el('datalist', { id: 'eyemessage-people' }, ...listed.map(c => el('option', { value: c.name }))));
    if (scope().kind !== 'none') body.append(youRow());
    if (!groups.length) {
        body.append(el('div', {
            className: 'eyemessage-empty',
            textContent: 'No senders yet.',
        }));
    }
    for (const [title, group] of groups) {
        const list = el('div', { className: 'eyemessage-list' });
        const shown = group.length > ROWS_SHOWN + 2 ? ROWS_SHOWN : group.length; // a fold of one or two saves nothing
        group.slice(0, shown).forEach(contact => contactRow(contact, list, relist, find));
        body.append(el('div', { className: 'eyemessage-group', textContent: title }), list);
        const rest = group.slice(shown);
        if (!rest.length) continue;
        const more = el('div', { className: 'eyemessage-list' });
        rest.forEach(contact => contactRow(contact, more, relist, find));
        const fold = el('details', { className: 'eyemessage-more', open: open.has(title) }, el('summary', { textContent: `${rest.length} more` }), more);
        fold.dataset.group = title;
        body.append(fold);
    }

    const apps = appsToList();
    if (apps.length) {
        const list = el('div', { className: 'eyemessage-list' });
        apps.forEach(app => appRow(app, list));
        body.append(el('div', { className: 'eyemessage-group', textContent: 'Apps' }), list);
    }

    if (accounts.length) {
        const list = el('div', { className: 'eyemessage-list' });
        for (const handle of accounts) {
            const defaultOn = Object.keys(handles).filter(app => handles[app] === handle).map(app => app || 'texts');
            const forget = el('div', { className: 'menu_button', textContent: 'Forget' });
            forget.addEventListener('click', () => { edit(s => forgetHandle(s, personaName(), handle)); fillPanel(body); });
            list.append(el('div', { className: 'eyemessage-row' },
                el('span', { className: 'eyemessage-name', textContent: handle }),
                el('span', { className: 'eyemessage-count', textContent: defaultOn.length ? `default on ${defaultOn.join(', ')}` : '' }),
                forget));
        }
        body.append(el('div', { className: 'eyemessage-group', textContent: `Your accounts as ${personaName()}` }), list);
    }

    const refresh = el('div', { className: 'menu_button', textContent: 'Refresh' });
    refresh.addEventListener('click', () => fillPanel(body));
    body.append(refresh);
}

/** A colour as the picker takes it: #rrggbb, from hex, rgb() or color(srgb ...). Any alpha is dropped. */
function pickerHex(css) {
    const hex = css.trim().match(/^#[0-9a-f]{6}/i)?.[0];
    if (hex) return hex.toLowerCase();
    const numbers = css.match(/[\d.]+/g)?.map(Number) ?? [];
    const rgb = /^color\(srgb/.test(css.trim()) ? numbers.slice(0, 3).map(v => v * 255) : numbers.slice(0, 3);
    return rgb.length === 3 ? '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('') : '#888888';
}

/** The Every chat / This chat switch: which level the Fonts and Colours folds edit. */
function levelSwitch() {
    const s = scope();
    if (s.kind === 'none') level = 'every';
    const button = (value, text) => {
        const node = el('div', { className: `menu_button${level === value ? ' eyemessage-on' : ''}`, textContent: text });
        node.addEventListener('click', () => { level = value; drawLooks(); });
        return node;
    };
    return el('div', { className: 'eyemessage-row eyemessage-level' }, button('every', 'Every chat'),
        ...(s.kind === 'none' ? [] : [button('chat', s.kind === 'character' ? `${s.title}'s chats` : 'This chat')]));
}
// What an unset field shows: on this chat's level, the field for every chat if it is set.
const fromEvery = (pick, what) => level === 'chat' && pick ? `Same as every chat (${pick})` : what;
const resetLabel = fallback => level === 'chat' ? 'Every chat' : fallback;
let drawLooks = () => {};

/**
 * A dropdown of faces, each drawn in itself: the default, then the faces of the usual families, then every other
 * family. Any name may be typed, to use a face that is not listed. Uses SillyTavern's select2; without it, a plain
 * list of names.
 * @param {{value: string, families: string[], evened: boolean, fallback: () => string, onPick: (name: string) => void}} o
 */
function faceSelect({ value, families, evened, fallback, onPick }) {
    const listed = new Set();
    const group = (label, faces) => {
        const fresh = faces.filter(face => !listed.has(face.name));
        fresh.forEach(face => listed.add(face.name));
        return fresh.length ? [el('optgroup', { label }, ...fresh.map(face => el('option', { value: face.name, textContent: face.name })))] : [];
    };
    let first = el('option', { value: '', textContent: fallback() });
    const select = el('select', { className: 'text_pole' },
        first,
        ...(value && !libraryFace(value) ? [el('option', { value, textContent: value })] : []),
        ...group('Suggested', facesIn(families)),
        ...FAMILIES.flatMap(family => group(family, facesIn([family]))));
    select.value = value ?? '';
    const $ = globalThis.jQuery;
    if (!$?.fn?.select2) {
        select.addEventListener('change', () => onPick(select.value));
        return { node: select, refresh: () => { first.textContent = fallback(); } };
    }
    // select2 puts its box beside the list, so the list needs a place first.
    const node = el('div', { className: 'eyemessage-select' }, select);
    const drawn = (state) => {
        if (!state.id) return state.text;
        const name = el('span', { textContent: state.text });
        name.style.fontFamily = `"${previewName(state.id)}", "${state.id}"`;
        // A hand is evened out where it is written, so it is here too, at the size it will be.
        if (evened) name.style.fontSizeAdjust = '0.5';
        return name;
    };
    $(select).select2({
        width: '100%', tags: true, templateResult: drawn, templateSelection: drawn,
        createTag: ({ term }) => cleanName(term) ? { id: cleanName(term), text: cleanName(term) } : null,
    });
    // The names are drawn in their faces from the first list opened: one request for the letters of all of them.
    $(select).on('select2:open', () => loadPreviews(facesIn(FAMILIES).map(face => face.name)));
    $(select).on('change', () => onPick(cleanName(select.value)));
    // select2 keeps its own copy of an option's text, so the default is replaced rather than renamed.
    const refresh = () => {
        const fresh = el('option', { value: '', textContent: fallback() });
        const value = select.value;
        first.replaceWith(fresh);
        first = fresh;
        select.value = value;
        $(select).trigger('change.select2');
    };
    return { node, refresh };
}

const SLOT_LABEL = Object.fromEntries(SLOTS.map(slot => [slot.key, slot.label]));

/**
 * The reader's faces: one dropdown per way of writing, then one per kind of paper, which falls back to its way of
 * writing. Picking sets the face at once, on everything on screen.
 */
function facesPanel() {
    const refreshers = [];
    const fontRow = (label, select) => el('div', { className: 'eyemessage-row eyemessage-pick' }, el('span', { className: 'eyemessage-name', textContent: label }), select.node);
    const picked = (change, name) => {
        setPicks(change);
        loadFace(name);
        refreshers.forEach(refresh => refresh());
    };
    // On this chat's level, a way of writing falls back to the face for every chat; a kind, to the face drawn for
    // its way of writing in this chat.
    const wayFace = key => (level === 'chat' ? drawnPicks() : everyPicks()).fonts?.[key];
    const ways = SLOTS.map((slot) => {
        const select = faceSelect({
            value: levelPicks().fonts?.[slot.key], families: slot.families, evened: ['hand', 'cursive'].includes(slot.key),
            fallback: () => fromEvery(everyPicks().fonts?.[slot.key], `Default (${slot.fallback})`),
            onPick: name => picked(picks => setPick(picks, 'fonts', slot.key, name), name),
        });
        refreshers.push(select.refresh);
        return fontRow(slot.label, select);
    });
    const kinds = KIND_ROWS.filter(row => row.maker).map((row) => {
        const slot = SLOTS.find(s => s.key === row.maker);
        const select = faceSelect({
            value: levelPicks().kinds?.[row.key]?.face, families: slot.families, evened: row.maker === 'hand',
            fallback: () => fromEvery(everyPicks().kinds?.[row.key]?.face, `Same as ${SLOT_LABEL[row.maker]} (${wayFace(row.maker) || slot.fallback})`),
            onPick: name => picked(picks => setPick(picks, 'kinds', row.key, name, 'face'), name),
        });
        refreshers.push(select.refresh);
        return fontRow(row.label, select);
    });
    return el('details', { className: 'eyemessage-more eyemessage-looks' },
        el('summary', { textContent: 'Fonts' }),
        el('small', { textContent: 'For every chat, or for this one over them. A face not on this computer is fetched from Google Fonts, as are the faces a style names; nothing is fetched for the defaults. A way of writing a message names comes before the face for its kind.' }),
        levelSwitch(),
        ...ways,
        el('div', { className: 'eyemessage-group', textContent: 'Kinds of paper' }),
        ...kinds);
}

/**
 * The reader's colours: the built-in looks, then each kind of paper and board, which falls back to its own. A
 * message's or a style's own colours still come first.
 */
function coloursPanel() {
    const theme = name => pickerHex(getComputedStyle(document.body).getPropertyValue(name));
    const refreshers = [];
    const changed = (change) => { setPicks(change); refreshers.forEach(refresh => refresh()); };
    const swatch = (picker, label) => el('label', { className: 'eyemessage-swatch' }, picker, el('small', { textContent: label }));
    const row = (label, swatches, reset) => el('div', { className: 'eyemessage-row' }, el('span', { className: 'eyemessage-name', textContent: label }), ...swatches, reset);

    const looks = LOOK_COLOURS.map((look) => {
        const reset = el('div', { className: 'menu_button', textContent: resetLabel(look.reset ?? 'Default') });
        const pickers = look.colours.map(([key, label, start]) => {
            // Unset, a picker shows what is drawn: the colour for every chat, else the built-in or the theme's.
            const shown = () => drawnPicks().looks?.[key] ?? start ?? theme(key === 'screen-ink' ? '--SmartThemeBodyColor' : '--SmartThemeQuoteColor');
            const picker = el('input', { type: 'color', value: shown(), title: `${look.label}: ${label}` });
            picker.addEventListener('input', () => changed(picks => setPick(picks, 'looks', key, picker.value)));
            return { key, picker, shown, label };
        });
        refreshers.push(() => {
            pickers.forEach(({ picker, shown }) => { picker.value = shown(); });
            reset.hidden = !look.colours.some(([key]) => levelPicks().looks?.[key]);
        });
        reset.addEventListener('click', () => changed(picks => look.colours.forEach(([key]) => setPick(picks, 'looks', key)))); 
        reset.hidden = !look.colours.some(([key]) => levelPicks().looks?.[key]);
        return row(look.label, pickers.map(p => swatch(p.picker, p.label)), reset);
    });

    // A kind's colours as drawn now, from a hidden box of that kind: its own, or what it falls back to.
    const probe = (kind) => {
        const box = el('div', { className: `custom-eye custom-eye-${kind.tag} custom-eye-surface ${kind.kinds.map(k => `custom-eye-k-${k}`).join(' ')}${kind.maker ? ` custom-eye-${kind.maker}` : ''}` });
        box.style.backgroundColor = 'var(--eye-sheet)';
        const host = el('div', { className: 'mes_text' }, box);
        host.style.cssText = 'position: absolute; visibility: hidden;';
        document.body.append(host);
        const style = getComputedStyle(box);
        const colours = { paper: pickerHex(style.backgroundColor), ink: pickerHex(style.color) };
        host.remove();
        return colours;
    };
    const kindRow = (kind) => {
        const [paperLabel, inkLabel] = kind.tag === 'sign' ? ['Board', 'Lettering'] : ['Paper', 'Ink'];
        const reset = el('div', { className: 'menu_button', textContent: resetLabel('Default') });
        const pickers = [['paper', paperLabel], ['ink', inkLabel]].map(([field, label]) => {
            const picker = el('input', { type: 'color', title: `${kind.label}: ${label}` });
            picker.addEventListener('input', () => changed(picks => setPick(picks, 'kinds', kind.key, picker.value, field)));
            return { field, label, picker };
        });
        const show = () => {
            const drawn = probe(kind);
            pickers.forEach(({ field, picker }) => { picker.value = drawn[field]; });
            reset.hidden = !(levelPicks().kinds?.[kind.key]?.paper || levelPicks().kinds?.[kind.key]?.ink);
        };
        reset.addEventListener('click', () => changed(picks => ['paper', 'ink'].forEach(field => setPick(picks, 'kinds', kind.key, '', field))));
        refreshers.push(show);
        return row(kind.label, pickers.map(p => p.picker), reset);
    };
    const fold = el('details', { className: 'eyemessage-more eyemessage-looks' },
        el('summary', { textContent: 'Colours' }),
        el('small', { textContent: 'For every chat, or for this one over them. A colour a message or a style gives still comes first.' }),
        levelSwitch(),
        ...looks,
        el('div', { className: 'eyemessage-group', textContent: 'Kinds of paper: paper, ink' }),
        ...KIND_ROWS.filter(kind => kind.tag === 'document').map(kindRow),
        el('div', { className: 'eyemessage-group', textContent: 'Kinds of sign: board, lettering' }),
        ...KIND_ROWS.filter(kind => kind.tag === 'sign').map(kindRow));
    // The kinds' colours are read from the page, so only once the fold is open and the stylesheet has loaded.
    fold.addEventListener('toggle', () => { if (fold.open) refreshers.forEach(refresh => refresh()); });
    return fold;
}

function addPanel() {
    const host = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!host) return () => {};
    // The Fonts and Colours folds, drawn again for the level or the chat; a fold that was open stays open.
    const looks = el('div');
    drawLooks = () => {
        const open = [...looks.children].map(fold => fold.open);
        looks.replaceChildren(facesPanel(), coloursPanel());
        [...looks.children].forEach((fold, at) => { fold.open = open[at] ?? false; });
    };
    const body = el('div');
    const where = el('small');
    const inject = el('input', { type: 'checkbox' });
    const hud = el('input', { type: 'checkbox' });
    hud.addEventListener('change', () => { edit((s) => { s.hud = hud.checked; }); setInstruction(); });
    const hudLabel = el('label', { className: 'checkbox_label', title: 'Adds a styled HUD screen to the prompt (about 1,100 characters).' },
        hud, el('span', { textContent: 'HUD example' }));
    // One box per kind of object: which ones the instructions cover. Every kind is drawn either way.
    const taughtBoxes = TAGS.map((tag) => {
        const box = el('input', { type: 'checkbox' });
        box.addEventListener('change', () => {
            edit((s) => { s.tags[tag] = box.checked; });
            setInstruction();
            if (tag === 'screen') hud.disabled = !box.checked;
        });
        return { tag, box };
    });
    const taughtList = el('div', { className: 'eyemessage-taught' },
        ...taughtBoxes.flatMap(({ tag, box }) => [el('label', { className: 'checkbox_label' }, box, el('span', { textContent: TAG_LABELS[tag] ?? tag })),
            ...(tag === 'screen' ? [hudLabel] : [])]));
    const scale = el('input', { type: 'number', className: 'text_pole eyemessage-scale',
        min: String(SCALE.min), max: String(SCALE.max), step: String(SCALE.step) });
    scale.addEventListener('input', () => {
        scope().ext.scale = Number(scale.value) || SCALE.default;
        applyPicks();
        SillyTavern.getContext().saveSettingsDebounced();
    });
    const styles = el('textarea', { className: 'text_pole eyemessage-styles', rows: 3, spellcheck: false,
        placeholder: '<club>color:gold;background:#080808</club>' });
    styles.addEventListener('change', () => { scope().ext.styles = styles.value.trim(); SillyTavern.getContext().saveSettingsDebounced(); });
    const share = el('input', { type: 'checkbox' });
    const header = el('div', { className: 'inline-drawer-toggle inline-drawer-header' },
        el('b', { textContent: 'EyeMessage' }),
        el('div', { className: 'inline-drawer-icon fa-solid fa-circle-chevron-down down' }),
    );
    host.append(el('div', { className: 'eyemessage-settings' },
        el('div', { className: 'inline-drawer' }, header,
            el('div', { className: 'inline-drawer-content' },
                el('label', { className: 'checkbox_label', title: 'Adds the instructions for writing messages as tags to the system prompt. On unless you turn it off.' },
                    inject, el('span', { textContent: 'Instruct the model' })),
                taughtList,
                el('label', { title: 'How big the drawn elements are, as a multiple. SillyTavern\'s own font scale moves the whole chat; this moves only these.' },
                    el('span', { textContent: 'Display element scale' }), scale),
                looks,
                el('label', { title: 'CSS by name, used with class="name" in any chat.' },
                    el('span', { textContent: 'Saved styles' }), styles),
                el('label', { className: 'checkbox_label', title: 'Off: this chat keeps its own colours, aliases, icons and accounts, and its branches inherit them. On: every chat of this character uses one set.' },
                    share, el('span', { textContent: 'Share with character' })),
                where,
                body,
            ),
        ),
    ));

    /** Shows the set that applies to the open chat. */
    const refresh = () => {
        const s = scope();
        inject.checked = store().inject;
        share.checked = s.kind === 'character';
        inject.disabled = s.kind === 'none';
        for (const { tag, box } of taughtBoxes) {
            box.checked = store().tags[tag] ?? true;
            box.disabled = s.kind === 'none' || !inject.checked;
        }
        hud.checked = store().hud;
        hud.disabled = s.kind === 'none' || !inject.checked || !(store().tags.screen ?? true);
        scale.value = String(elementScale());
        styles.value = savedStyles();
        share.disabled = !s.key;
        where.textContent = s.kind === 'none' ? 'Open a chat.'
            : s.kind === 'character' ? `Shared by all of ${s.title}'s chats.`
                : 'Kept in this chat.';
        fillPanel(body);
        drawLooks();
    };
    inject.addEventListener('change', () => { edit((s) => { s.inject = inject.checked; }); setInstruction(); refresh(); });
    share.addEventListener('change', () => { setShared(share.checked); collectNames(); onChatChanged(); });
    // The chat can be large, so it is scanned when the panel is opened or the chat changes, not on every message.
    header.addEventListener('click', refresh);
    refresh();
    return refresh;
}

let refreshPanel = () => {};

/** Everything that depends on which chat is open. */
function onChatChanged() {
    moveLegacy();
    collectNames();
    setInstruction();
    applyPicks();
    loadPickedFaces();
    refreshPanel();
}
eventSource.on(eventTypes.CHAT_CHANGED, () => {
    try {
        onChatChanged();
    } catch (error) {
        console.error('[EyeMessage] Could not load this chat\'s colours, aliases, icons and accounts; tags are still drawn.', error);
    }
});

try {
    registerCommands();
} catch (error) {
    console.error('[EyeMessage] The slash commands failed to register; tags are still drawn.', error);
}

try {
    forgetOldFaces();
    refreshPanel = addPanel();
    onChatChanged();
} catch (error) {
    console.error('[EyeMessage] The settings panel failed to load; tags are still drawn.', error);
}
