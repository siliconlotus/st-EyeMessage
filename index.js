// EyeMessage: draws message and object tags (<thread>, <sms>, <dm>, <chat>, <email>, <document>, <sign>, <screen>)
// as styled objects in chat. The tags themselves are listed in render.js.
// The chat file and the prompt keep the plain tags; only the display changes. The look lives in style.css.
import {
    renderArtifacts, expandShorthand, typedHandles, conversationsIn, commandToTag, splitCommands, collectContacts, namesIn, channelsIn, channelKey, mergeChatBlocks, wrapThreads, ANY_CHANNEL, normaliseName, autoHex, pickRules, youRule, classRules, calloutRules, setReaderValues, isWritten, STYLE_ROWS, CALLOUTS, isReserved, appsIn, readIcon, iconRule,
    instructionFor, TAGS, TAG_LABELS,
} from './render.js';
import { allowOutsideImages, cssValue, declarations, iconsDrawn, withCss } from './html.js';
import { setChatStyles, stylesInChat, stylesForReply, savedWith } from './structure.js';
import { SLOTS, FAMILIES, facesIn, libraryFace, cleanName, isWebFace, facesNamed, faceUrl, previewUrl, previewName, sizedFaces, asPreview } from './fonts.js';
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
// How much the looks that move (blink, pulse, flicker) move: a model reaches for them unasked, so the reader says.
const MOTIONS = { full: 'Full', gentle: 'Gentle: slower and shallower', off: 'Off: nothing moves' };
const motion = () => Object.hasOwn(MOTIONS, scope().ext.motion) ? scope().ext.motion : 'full';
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
            setReaderValues(drawnPicks().defaults);
            const drawn = renderArtifacts(mes, ownNames(), personaName());
            addIcons(iconsDrawn(drawn));
            facesNamed(drawn).forEach(loadFace);
            return drawn;
        },
        { stage: messageFormatter.stage.AFTER_REGEX },
    );
}

/** Puts text in the reader's reply box, on a line after what is already there, for them to edit and send. */
function addToReply(text) {
    const box = /** @type {HTMLTextAreaElement} */ (document.getElementById('send_textarea'));
    if (!box) return;
    box.value = box.value.trim() ? `${box.value.replace(/\s+$/, '')}\n${text}` : text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.focus();
}
// A button or link in the latest message is a choice: pressed, its value, else its words, go in the reply. An older
// menu is one the story has moved past, so its choices do nothing. Heard before SillyTavern's own click on a
// message, which would open the editor when Click to Edit is on.
document.addEventListener('click', (event) => {
    const choice = /** @type {HTMLButtonElement|null} */ (/** @type {Element} */ (event.target).closest?.('#chat .custom-eye-sw-choice'));
    if (!choice) return;
    event.stopPropagation();
    if (choice.disabled || !choice.closest('.last_mes')) return;
    const said = choice.value.trim() || choice.textContent?.trim();
    if (said) addToReply(said);
}, true);
// An older menu's choices are out of reach of the keyboard too, and say so; the latest message's come back into it.
const quietOldChoices = () => {
    for (const choice of document.querySelectorAll('#chat .custom-eye-sw-choice:not(:disabled)')) {
        if (choice.closest('.last_mes')) { choice.removeAttribute('aria-disabled'); choice.removeAttribute('tabindex'); }
        else { choice.setAttribute('aria-disabled', 'true'); choice.setAttribute('tabindex', '-1'); }
    }
};
let quieting = 0;
const chatBox = document.getElementById('chat');
if (chatBox) new MutationObserver(() => { cancelAnimationFrame(quieting); quieting = requestAnimationFrame(quietOldChoices); })
    .observe(chatBox, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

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
        addToReply(written);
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
/** Sets or clears one value of a level's picks (undefined clears it), dropping a class once it holds nothing. */
function setPick(picks, group, key, value, field) {
    const fields = picks[group] ??= {};
    const target = field ? fields[key] ??= {} : fields;
    const name = field ?? key;
    if (value === undefined || value === '') delete target[name]; else target[name] = value;
    if (field && !Object.keys(target).length) delete fields[key];
}
/** Fetches the faces drawn in the open chat. */
const loadPickedFaces = () => {
    Object.values(drawnPicks().defaults ?? {}).flatMap(values => [values?.font, values?.labelFont]).forEach(name => loadFace(cleanName(name)));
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
    document.documentElement.dataset.eyemessageMotion = motion();
    sheet('eyemessage-colours').textContent = [
        `:root { --eyemessage-scale: ${elementScale()}; }`,
        ...(({ defaults, callout }) => { setReaderValues(defaults); return [...classRules(defaults), ...calloutRules(callout)]; })(drawnPicks()),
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

/** The Every chat / This chat switch: which level the Styles editor sets. */
function levelSwitch(onSwitch) {
    const s = scope();
    if (s.kind === 'none') level = 'every';
    const button = (value, text) => {
        const node = el('div', { className: `menu_button${level === value ? ' eyemessage-on' : ''}`, textContent: text });
        node.addEventListener('click', () => { level = value; onSwitch(); });
        return node;
    };
    return el('div', { className: 'eyemessage-row eyemessage-level' }, button('every', 'Every chat'),
        ...(s.kind === 'none' ? [] : [button('chat', s.kind === 'character' ? `${s.title}'s chats` : 'This chat')]));
}
// What an unset value shows: on this chat's level, the value for every chat if it is set.
const fromEvery = (pick, what) => level === 'chat' && pick !== undefined ? `Same as every chat (${pick})` : what;

/**
 * A dropdown of faces, each drawn in itself: the default, then the faces of the usual families, then every other
 * family. Any name may be typed, to use a face that is not listed. Uses SillyTavern's select2; without it, a plain
 * list of names.
 * @param {{value: string, families: string[], evened: boolean, fallback: () => string, onPick: (name: string) => void, parent?: Element}} o
 */
function faceSelect({ value, families, evened, fallback, onPick, parent }) {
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
        // In a modal popup, a list put on <body> would sit under it, out of reach.
        ...(parent ? { dropdownParent: $(parent) } : {}),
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

// ---- Styles ----
// The class tree, one line to a class, a way of writing, or the callouts; each opens an editor of what its
// class's drawing reads, set for every chat or for this one.

const ROW = Object.fromEntries(STYLE_ROWS.map(row => [row.key, row]));
const CALLOUT_ROW = { key: 'callout', label: 'Callouts', depth: 1, uses: [], selector: '.custom-eye-callout' };
const LABEL = { text: 'All objects', document: 'Paper', sign: 'Signs', screen: 'Screens', hud: 'HUD', sms: 'Text message', dm: 'Direct message', chat: 'Live chat' };
/** What one of a class is called in a sentence. */
const NOUN = { document: 'paper', sign: 'sign', screen: 'screen' };
const nounOf = row => NOUN[row.key] ?? labelOf(row).toLowerCase();
const labelOf = row => LABEL[row.key] ?? row.label;
const PROPERTY = { font: 'Font', size: 'Size', color: 'Colour', bg: 'Background', accent: 'Accent', labelFont: 'Label font', signature: 'Signature', masthead: 'Masthead', written: 'Written', columns: 'Columns', radius: 'Corners', tail: 'Tail' };
/** The families a class's font list opens on. */
const FACE_FAMILIES = { document: ['Serif', 'Handwriting', 'Typewriter'], sign: ['Sans', 'Serif', 'Classical'], screen: ['Sans', 'Mono', 'Tech', 'Pixel'] };
const WAY_SLOT = { printed: 'printed', typed: 'typed', till: 'till', handwritten: 'hand', cursive: 'cursive' };
const slotOf = key => SLOTS.find(slot => slot.key === key);
const familiesOf = row => row.way ? slotOf(WAY_SLOT[row.key]).families : FACE_FAMILIES[row.tag] ?? ['Sans'];
const THEMED = new Set(['hud', 'dashboard', 'terminal']);

const LETTER = 'Dear Tom,\nThe spare key is under the mat, as it always was.\n<signature>Mara</signature>';
/** What each kind of paper usually says, as its sample. None names a way of writing, which would hide the kind's own font. */
const PAPERS = {
    letter: `<letter><date>March 3</date>\n${LETTER}</letter>`,
    note: '<note>Gone to the shop.\nThe key is under the mat.\n<signature>M.</signature></note>',
    postcard: '<postcard>The sea is freezing and the chips are good.\nBack on Sunday.\n<signature>Ann</signature></postcard>',
    diary: '<diary><date>March 3</date>\nFound the key at last. It was under the mat all along.</diary>',
    invitation: '<invitation align="center">Mara and Tom Hale\nrequest the pleasure of your company\n<date>Saturday, March 3, at eight</date><place>The Old Mill</place></invitation>',
    page: '<page number="47" title="Of Keys">A key is safest where no one looks<footnote>Under the mat, as a rule.</footnote>, and so it is seldom safe for long.</page>',
    book: '<book title="Of Keys" page="46"><page>A key is safest where no one looks.</page><page>It is therefore seldom safe for long.</page></book>',
    poem: '<poem title="The Key" align="center">It lay all winter\nunder the mat.\n\nNo one had asked.</poem>',
    memo: '<memo title="Memorandum"><to>All staff</to><from>M. Hartwell</from><subject>Spare keys</subject>\nKeys are to be signed for at the front desk.</memo>',
    report: '<report title="Incident Report"><case>0317</case><officer>Sgt. Hale</officer><findings>No sign of forced entry. The spare key was found under the mat, where it always was.</findings></report>',
    contract: '<contract title="Lease"><tenant>Tom Hale</tenant><term>12 months</term><clause>The tenant shall keep one key.</clause><clause>The spare stays under the mat.</clause><signature>Tom Hale</signature></contract>',
    newspaper: '<newspaper><masthead>The Daily Post</masthead><headline>Spare Key Found Under Mat</headline><subhead>It Was There All Along, Says Owner</subhead><byline>By Mara Hartwell</byline><dateline>March 3</dateline>\nThe key was where it always was, neighbours said on Monday.</newspaper>',
    poster: '<poster title="The Mill Lane Fair" align="center"><subtitle>Saturday, March 3</subtitle><headline>Music, Cider and a Prize Pig</headline><footer>All welcome</footer></poster>',
    telegram: '<telegram title="Telegram"><to>Tom Hale</to><from>Mara</from>\nKEY UNDER MAT STOP COME AT ONCE STOP</telegram>',
    parchment: '<parchment title="A Proclamation">Let it be known that the key to the mill is lost, and that whoever finds it shall be rewarded.\n<signature>Cassian</signature></parchment>',
    receipt: '<receipt><header>Hale and Sons</header><item price="1.80">Bread</item><item qty="2" price="2.40">Milk</item><total>4.20</total><footer>Thank you</footer></receipt>',
    invoice: '<invoice title="Invoice 0317"><to>Tom Hale</to><new_lock>24.00</new_lock><labour>30.00</labour><total>54.00</total><footer>Due in 30 days</footer></invoice>',
    bill: '<bill title="The Old Mill"><table_4>2 covers</table_4><soup>6.00</soup><cider>4.50</cider><total>10.50</total></bill>',
    ticket: '<ticket title="Admit One"><event>The Mill Lane Fair</event><date>March 3</date><seat>B 12</seat></ticket>',
};
/** A built-in sample of each class, drawn by the renderer itself. */
function sampleTags(row) {
    const named = row.key === row.tag ? '' : ` class="${row.key}"`;
    if (row.key === 'callout') return '<screen title="Callouts"><notice>Worth knowing.</notice><tip>Worth doing.</tip><important>Do not miss.</important><warning>Take care.</warning><caution>Stop.</caution></screen>';
    if (row.way || row.key === 'text') return `<letter${row.way ? ` class="${row.key}"` : ''}><date>March 3</date>\n${LETTER}</letter>`;
    if (Object.hasOwn(PAPERS, row.key)) return PAPERS[row.key];
    return {
        document: `<document${named}><date>March 3</date><room>12</room><ref>0317</ref><keys>2</keys>\n${LETTER}</document>`,
        sign: `<sign${named}>Open daily\n<weekdays>9 to 5</weekdays><saturday>10 to 4</saturday><sunday>Closed</sunday></sign>`,
        screen: `<screen${named} title="Status"><hp>40/50</hp><location>Hull</location><crew>12</crew><shift>Night</shift>\nAll systems nominal.</screen>`,
        sms: '<sms from="Ann">See you at eight?</sms>',
        dm: '<dm from="Ann" app="Chatter">See you at eight?</dm>',
        email: '<email from="Ann" subject="Dinner">See you at eight.</email>',
        chat: '<chat title="#general">Ann: anyone up?\nBen: always</chat>',
    }[row.tag];
}
/** The renderer's HTML as SillyTavern shows it, its classes prefixed. */
const asShown = html => html.replace(/class="([^"]*)"/g, (_, names) => `class="${names.split(' ').map(name => name.startsWith('eye') ? `custom-${name}` : name).join(' ')}"`);
/** A class's sample: the newest one drawn in this chat, else the built-in one, in a box like a message's. */
function sampleNode(row, fromChat) {
    const host = el('div', { className: 'mes_text eyemessage-sample' });
    const drawn = fromChat && [...document.querySelectorAll(`#chat ${row.selector}`)].filter(node => !node.parentElement.closest('.custom-eye')).at(-1);
    if (drawn) host.append(drawn.cloneNode(true));
    else host.innerHTML = asShown(renderArtifacts(sampleTags(row), new Set(), personaName()));
    return host;
}

const firstFace = family => family.split(',')[0].trim().replace(/^["']|["']$/g, '').replace(/^(-apple-system|system-ui|BlinkMacSystemFont)$/, 'system font');
/** What each class draws now, read from hidden samples of all of them at once: its face and its colours. */
function probeAll(rows) {
    const hosts = rows.map(row => sampleNode(row, false));
    const holder = el('div', {}, ...hosts);
    holder.style.cssText = 'position: absolute; left: -9999px; top: 0; visibility: hidden; width: 40em;';
    document.body.append(holder);
    const found = new Map(rows.map((row, at) => {
        const box = hosts[at].querySelector(row.way || row.key === 'text' || row.key === 'callout' ? '.custom-eye' : row.selector) ?? hosts[at].querySelector('.custom-eye');
        if (!box) return [row.key, {}];
        const style = getComputedStyle(box);
        const text = getComputedStyle(box.querySelector('.custom-eye-sw') ?? box);
        const themed = THEMED.has(row.key);
        const colours = {
            color: pickerHex(themed ? style.getPropertyValue('--element-shell') : style.color),
            bg: pickerHex(themed ? style.getPropertyValue('--element-base') : style.backgroundColor),
            accent: pickerHex(row.tag === 'sign' ? style.borderTopColor : style.getPropertyValue('--element-accent')),
        };
        const callouts = Object.fromEntries(CALLOUTS.map(level => [level, pickerHex(getComputedStyle(box.querySelector(`.custom-eye-callout-${level}`) ?? box).getPropertyValue('--callout-hue'))]));
        return [row.key, { family: text.fontFamily, face: firstFace(text.fontFamily), size: style.fontSize, ...colours, callouts }];
    }));
    holder.remove();
    return found;
}

/** Each change is drawn at once; the written look and the columns are the renderer's, so the chat's tags are drawn again. */
function redrawChat() {
    const { chat, updateMessageBlock, streamingProcessor } = SillyTavern.getContext();
    if (typeof updateMessageBlock !== 'function') return;
    const streaming = streamingProcessor && !streamingProcessor.isFinished ? chat.length - 1 : -1;
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
        const id = Number(node.getAttribute('mesid'));
        const shown = chat[id]?.extra?.display_text ?? chat[id]?.mes;
        // A message open for editing holds its textarea where the drawing goes; it is drawn when it is saved.
        if (id === streaming || node.querySelector('.edit_textarea') || !shown?.includes('<')) continue;
        updateMessageBlock(id, chat[id]);
    }
}

/** The nearest class above with a value for this property in what is drawn, for "Same as Document"; none where the
 *  class, or one nearer, sets its own, as a receipt does its columns. */
function inheritedFrom(row, field) {
    for (let at = row; at && !at.sets?.includes(field);) {
        at = ROW[at.parent];
        if (at && drawnPicks().defaults?.[at.key]?.[field] !== undefined) return at;
    }
    return null;
}

/** One property's control in the editor, with its reset. */
function control(row, use, redraw, drawn, parent) {
    // A part with a face of its own, such as a signature or a masthead, keeps it under its own name.
    const part = slotOf(use);
    const [key, field] = part ? [use, 'font'] : [row.key, use];
    const own = () => levelPicks().defaults?.[key]?.[field];
    const every = () => everyPicks().defaults?.[key]?.[field];
    const set = (value, again = true) => {
        setPicks(picks => setPick(picks, 'defaults', key, value, field));
        if (use === 'written' || use === 'columns') redrawChat();
        if (again) redraw();
    };
    const reset = el('div', { className: 'menu_button', textContent: 'Reset', title: 'Back to what it inherits' });
    reset.hidden = own() === undefined;
    reset.addEventListener('click', () => set(undefined));
    // On the every-chat level, what is drawn may be this chat's own, which comes first here.
    const chatsOwn = level === 'every' && store().defaults?.[key]?.[field] !== undefined
        ? [el('small', { className: 'eyemessage-note', textContent: 'This chat has its own, which it draws.' })] : [];
    const line = (...nodes) => el('div', { className: 'eyemessage-row eyemessage-pick' }, el('span', { className: 'eyemessage-name', textContent: PROPERTY[use] }), ...nodes, reset, ...chatsOwn);
    const from = inheritedFrom(row, field);
    if (use === 'font' || use === 'labelFont' || part) {
        const fallback = part ? `Default (${part.fallback})`
            : use === 'labelFont' ? 'Same as its font'
                : `${from ? `Same as ${labelOf(from)}` : 'Default'} (${drawn.face})`;
        const select = faceSelect({
            value: own(), families: part ? part.families : use === 'labelFont' ? ['Gothic', 'Classical', 'Tech', 'Pixel', 'Period', 'Sans'] : familiesOf(row),
            evened: row.key === 'handwritten' || row.key === 'cursive',
            fallback: () => fromEvery(every(), fallback),
            onPick: (name) => { loadFace(name); set(name || undefined); },
            parent,
        });
        reset.hidden = true; // the list's first entry is its reset
        return line(select.node);
    }
    if (use === 'size') {
        const input = el('input', { type: 'number', className: 'text_pole', min: '0.5', max: '3', step: '0.05', value: own() ?? '',
            placeholder: fromEvery(every(), `${from ? `Same as ${labelOf(from)}` : 'Default'} (${drawnPicks().defaults?.[from?.key]?.size ?? 1})`) });
        input.addEventListener('change', () => {
            const size = Number(input.value);
            if (!input.value) set(undefined);
            else if (size >= 0.5 && size <= 3) set(size);
            else input.value = own() ?? ''; // out of range: what was set stays
        });
        return line(input);
    }
    if (use === 'radius') {
        const input = el('input', { type: 'number', className: 'text_pole', min: '0', max: '40', step: '1', value: own() ?? '',
            placeholder: fromEvery(every(), 'Default (16 px)') });
        input.addEventListener('change', () => {
            const radius = Number(input.value);
            if (!input.value) set(undefined);
            else if (radius >= 0 && radius <= 40) set(radius);
            else input.value = own() ?? '';
        });
        return line(input);
    }
    if (use === 'tail') {
        const select = el('select', { className: 'text_pole' },
            el('option', { value: '', textContent: fromEvery(every() === undefined ? undefined : every() ? 'a tail' : 'no tail', 'Default (a tail)') }),
            el('option', { value: 'on', textContent: 'A tail: the corner by the sender is sharp' }),
            el('option', { value: 'off', textContent: 'No tail: every corner round' }));
        select.value = own() === undefined ? '' : own() ? 'on' : 'off';
        select.addEventListener('change', () => set(select.value ? select.value === 'on' : undefined));
        return line(select);
    }
    if (use === 'written') {
        const select = el('select', { className: 'text_pole' },
            el('option', { value: '', textContent: fromEvery(every() === undefined ? undefined : every() ? 'written' : 'a form',
                from ? `Same as ${labelOf(from)} (${drawnPicks().defaults[from.key].written ? 'written' : 'a form'})` : `Default (${row.written ? 'written' : 'a form'})`) }),
            el('option', { value: 'on', textContent: 'Written: fields as lines of writing' }),
            el('option', { value: 'off', textContent: 'A form: fields as labelled rows' }));
        select.value = own() === undefined ? '' : own() ? 'on' : 'off';
        select.addEventListener('change', () => set(select.value ? select.value === 'on' : undefined));
        return line(select);
    }
    if (use === 'columns') {
        const named = { auto: 'automatic', 1: 'one per line' };
        const say = value => named[value] ?? String(value);
        const select = el('select', { className: 'text_pole' },
            el('option', { value: '', textContent: fromEvery(every() === undefined ? undefined : say(every()),
                from ? `Same as ${labelOf(from)} (${say(drawnPicks().defaults[from.key].columns)})` : `Default (${say(row.columns)})`) }),
            el('option', { value: 'auto', textContent: 'Automatic: boxes sized to what they hold' }),
            el('option', { value: '1', textContent: 'One per line, with no boxes' }),
            ...[2, 3, 4].map(n => el('option', { value: String(n), textContent: `${n} even columns, fewer where narrow` })));
        select.value = String(own() ?? '');
        select.addEventListener('change', () => set(select.value === 'auto' ? 'auto' : Number(select.value) || undefined));
        return line(select);
    }
    // A colour: unset, the picker shows what is drawn.
    const picker = el('input', { type: 'color', value: own() ?? drawn[use] ?? '#888888' });
    picker.addEventListener('input', () => set(picker.value, false));
    picker.addEventListener('change', () => redraw());
    return line(picker);
}

/** The callouts' editor: a colour for each level. */
function calloutControls(redraw, { callouts: drawn }) {
    return CALLOUTS.map((name) => {
        const own = () => levelPicks().callout?.[name];
        const picker = el('input', { type: 'color', value: own() ?? drawn[name] });
        picker.addEventListener('input', () => setPicks(picks => setPick(picks, 'callout', name, picker.value)));
        picker.addEventListener('change', () => redraw());
        const reset = el('div', { className: 'menu_button', textContent: 'Reset' });
        reset.hidden = !own();
        reset.addEventListener('click', () => { setPicks(picks => setPick(picks, 'callout', name)); redraw(); });
        return el('div', { className: 'eyemessage-row eyemessage-pick' }, el('span', { className: 'eyemessage-name', textContent: name[0].toUpperCase() + name.slice(1) }), picker, reset);
    });
}

// ---- Your styles ----
// A saved style is CSS by name, for any tag to use with class. The controls each read and write a declaration or
// two of it; the CSS box holds all of it. The CSS is the only record.

/** The properties a control reads, the one that counts first; one not set yet is written as `fresh`. */
const STYLE_CONTROLS = {
    font: { from: ['--element-font', 'font-family'], fresh: 'font-family', families: FAMILIES },
    labelFont: { from: ['--element-label-font'], fresh: '--element-label-font', families: ['Gothic', 'Classical', 'Tech', 'Pixel', 'Period', 'Sans'] },
    color: { from: ['color'], fresh: 'color' },
    bg: { from: ['background', 'background-color', '--element-ground'], fresh: 'background' },
    accent: { from: ['--element-accent'], fresh: '--element-accent' },
};
/** What a style's sample may be drawn on: a style can be put on any of them. */
const SAMPLE_ON = {
    screen: { label: 'A screen', tags: name => `<screen class="${name}" title="Status"><hp>40/50</hp><location>Hull</location>\n<crew><captain>Vale</captain><mate>Orr</mate></crew></screen>` },
    line: { label: 'A line in a screen', tags: name => `<screen title="Status"><hp>40/50</hp><location class="${name}">Hull</location></screen>` },
    document: { label: 'Paper', tags: name => `<letter class="${name}"><date>March 3</date>\n${LETTER}</letter>` },
    sign: { label: 'A sign', tags: name => `<sign class="${name}">Open daily\nNine till five</sign>` },
};
/** What a style is most likely for, from what it sets: a whole object's look, a hand, or a word's. */
const likelyOn = css => /--element-|background|border/i.test(css) ? 'screen' : /font-family/i.test(css) ? 'document' : 'line';
/** The saved styles, or those the chat's messages define, as CSS by lower-case name. */
const stylesFrom = where => where === 'chat' ? stylesInChat(SillyTavern.getContext().chat ?? []) : stylesInChat([], savedStyles());
const saveStyle = (name, css, as) => {
    scope().ext.styles = savedWith(savedStyles(), name, css, as);
    SillyTavern.getContext().saveSettingsDebounced();
};
/** A name not saved yet: the one given, else with the first free number after it. */
function freeName(base) {
    const taken = stylesFrom('saved');
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
}
/** Whether a style may have this name: a word a message can write in class, and that is not text's own HTML, such as b. */
const canName = name => /^[a-z][\w-]{0,31}$/.test(name) && stylesInChat([], `<${name}></${name}>`).has(name);

/** A sample of a style as its CSS stands, drawn by the renderer. */
function styleSample(name, css, on) {
    setChatStyles(new Map([[name, css]]));
    const html = renderArtifacts(SAMPLE_ON[on].tags(name), new Set(), personaName());
    stylesRead = ''; // the chat's own are read again before a message is drawn
    facesNamed(html).forEach(loadFace);
    return asShown(html);
}

/** A CSS colour as the picker takes it. */
function hexOf(css) {
    const probe = el('i');
    probe.style.color = css;
    document.body.append(probe);
    const hex = pickerHex(getComputedStyle(probe).color);
    probe.remove();
    return hex;
}

/**
 * The editor of a style: its name, a sample, controls for the usual properties, and all of its CSS. One a message
 * defines is shown, and can be kept.
 * @param {{name: string, where: 'saved'|'chat', on?: string}} item `on` is remembered while the window is open.
 * @param {{parent: Element, release: (within: Element) => void, choose: (name: string) => void, confirm: (question: string) => Promise<boolean>}} popup
 */
function styleEditor(item, { parent, release, choose, confirm }) {
    const { name, where } = item;
    const mine = where === 'saved';
    let css = stylesFrom(where).get(name) ?? '';
    item.on ??= likelyOn(css);

    const sample = el('div', { className: 'mes_text eyemessage-sample' });
    const drawSample = () => { sample.innerHTML = styleSample(name, css, item.on); };
    const on = el('select', { className: 'text_pole' }, ...Object.entries(SAMPLE_ON).map(([value, { label }]) => el('option', { value, textContent: label })));
    on.value = item.on;
    on.addEventListener('change', () => { item.on = on.value; drawSample(); drawControls(); });
    const row = (label, ...nodes) => el('div', { className: 'eyemessage-row eyemessage-pick' }, el('span', { className: 'eyemessage-name', textContent: label }), ...nodes);
    const button = (textContent, title, act) => {
        const node = el('div', { className: 'menu_button', textContent, title, role: 'button', tabIndex: 0 });
        node.addEventListener('click', act);
        node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); act(); } });
        return node;
    };

    const box = el('textarea', { className: 'text_pole eyemessage-styles', rows: 10, spellcheck: false, readOnly: !mine, ariaLabel: `CSS of ${name}`,
        placeholder: 'color: gold;\nbackground: #080808;' });
    // One declaration to a line. It is not laid out again while it is typed in.
    const fillBox = () => { box.value = declarations(css).map(one => `${one};`).join('\n'); };
    const controls = el('div');
    const change = (next) => { css = next; saveStyle(name, css); drawSample(); };
    let typing;
    box.addEventListener('input', () => {
        change(box.value);
        // The controls follow a moment after the last key, not at the end, when a click on one would miss it.
        clearTimeout(typing);
        typing = setTimeout(() => { if (box.isConnected) drawControls(); }, 300);
    });
    box.addEventListener('change', redrawChat);

    const styleControl = (use) => {
        const { from, fresh, families } = STYLE_CONTROLS[use];
        const property = from.find(one => cssValue(css, one)) ?? fresh;
        const value = () => cssValue(css, property);
        const set = (next) => { change(withCss(css, property, next)); fillBox(); };
        const clear = () => { change(from.reduce((left, one) => withCss(left, one), css)); fillBox(); redrawChat(); drawControls(); };
        if (families) {
            const [, ...rest] = (value() ?? '').split(',');
            const select = faceSelect({
                value: value() ? cleanName(firstFace(value())) : undefined, families, evened: false, parent,
                fallback: () => use === 'labelFont' ? 'Same as its font' : 'Default',
                // The faces it falls back to stay.
                onPick: (face) => { if (!face) return clear(); set([`"${face}"`, ...rest].join(',')); redrawChat(); },
            });
            return row(PROPERTY[use], select.node);
        }
        if (value() && !CSS.supports('color', value())) return row(PROPERTY[use], el('small', { className: 'eyemessage-note', textContent: 'More than a colour: set in the CSS.' }));
        const drawn = getComputedStyle(sample.querySelector(item.on === 'line' ? '.custom-eye-sw-cell[style], .custom-eye-sw [style]' : '.custom-eye') ?? sample);
        const now = value() ?? { color: drawn.color, bg: drawn.backgroundColor, accent: drawn.getPropertyValue('--element-accent') }[use];
        const picker = el('input', { type: 'color', value: hexOf(now), ariaLabel: PROPERTY[use] });
        const reset = button('Reset', 'Takes it out of the CSS', clear);
        reset.hidden = !value();
        picker.addEventListener('input', () => { set(picker.value); reset.hidden = false; });
        picker.addEventListener('change', redrawChat);
        return row(PROPERTY[use], picker, reset);
    };
    function drawControls() {
        release(controls);
        controls.replaceChildren(...(mine ? Object.keys(STYLE_CONTROLS).map(styleControl) : []));
    }

    const notes = [
        !mine && 'A message in this chat defines it, for this chat.',
        mine && stylesFrom('chat').has(name) && 'This chat defines its own of this name, which it draws.',
        `Used with class="${name}" on any tag${isReserved(name) ? '.' : `, or as <${name}>, a screen in this style.`}`,
    ].filter(Boolean);
    const title = mine
        ? el('input', { type: 'text', className: 'text_pole eyemessage-style-name', value: name, maxLength: 32, spellcheck: false, ariaLabel: 'Name',
            title: 'Letters, digits, - and _. Messages that use the old name lose the style.' })
        : el('h3', { textContent: name });
    if (mine) title.addEventListener('change', () => {
        const as = title.value.trim().toLowerCase();
        if (as === name) { title.value = name; return; }
        const wrong = !canName(as) ? 'A style\'s name starts with a letter and has only letters, digits, - and _, and is not an HTML tag for text.'
            : stylesFrom('saved').has(as) ? `There is already a style named ${as}.` : '';
        if (wrong) { globalThis.toastr?.warning(wrong, 'EyeMessage'); title.value = name; return; }
        saveStyle(name, css, as);
        redrawChat();
        choose(as);
    });

    const add = (as) => { saveStyle(as, css); redrawChat(); choose(as); };
    const actions = mine
        ? [button('Duplicate', 'Makes a copy to change', () => add(freeName(name.slice(0, 28)))),
            button('Delete', 'Deletes this style', async () => {
                if (!await confirm(`Delete the style ${name}? Messages that use it will be drawn without it.`)) return;
                saveStyle(name, null);
                redrawChat();
                choose('');
            })]
        : canName(name) ? [button('Keep', 'Saves it, for every chat', async () => {
            if (stylesFrom('saved').has(name) && !await confirm(`Replace your saved style ${name} with this chat's?`)) return;
            add(name);
        })] : [];

    fillBox();
    drawSample();
    // The colours a picker shows unset are read from the sample, once it is in the page.
    queueMicrotask(drawControls);
    return [title, el('small', { className: 'eyemessage-note', textContent: notes.join(' ') }), row('Show on', on), sample, controls,
        el('label', { className: 'eyemessage-css' }, el('span', { textContent: 'CSS' }), box), el('div', { className: 'eyemessage-row' }, ...actions)];
}

/** Whether the level being set has a value of its own for this line. */
const isSet = row => row.key === 'callout'
    ? Object.values(levelPicks().callout ?? {}).some(value => value !== undefined)
    : [row.key, ...row.uses.filter(use => slotOf(use))].some(key => Object.values(levelPicks().defaults?.[key] ?? {}).some(value => value !== undefined));
/** Whether this chat has drawn one of this class. */
const inChat = row => !!document.querySelector(`#chat ${row.selector}`);
/** The tree: a class's kinds fold under it; messages and the ways of writing fold under a name of their own. */
const kindsOf = row => STYLE_ROWS.filter(kind => kind.parent === row.key && !kind.way);
const FOLDERS = [
    { key: 'messages', label: 'Messages', rows: ['sms', 'dm', 'email', 'chat'].map(key => ROW[key]) },
    { key: 'ways', label: 'Ways of writing', rows: STYLE_ROWS.filter(row => row.way) },
];
const TREE = [ROW.text, ROW.document, ROW.sign, ROW.screen, ...FOLDERS, CALLOUT_ROW];
/** The keys of the classes above a line, nearest first. */
const ancestors = row => { const keys = []; for (let at = ROW[row.parent]; at; at = ROW[at.parent]) keys.push(at.key); return keys; };
/** Which objects a line's values reach, said plainly over its editor. */
const reach = row => row.key === 'text' ? 'The size of every object; each class may set its own on top.'
    : row.key === 'callout' ? 'The colour of each kind of callout, in any object.'
        : row.way ? `Writing made this way, in any object: class="${row.key}".`
            : kindsOf(row).length ? `Every ${nounOf(row)}, and each kind of it below that does not set its own.`
                : row.parent && row.parent !== 'text' ? `Every ${nounOf(row)}: a kind of ${nounOf(ROW[row.parent])}, taking what it does not set from it.`
                    : `Every ${nounOf(row)}.`;

/**
 * The Styles popup: the class tree on the left, the chosen line's sample and properties on the right, and which
 * level they are set for above both. Every change is drawn at once, in the sample and in the chat.
 */
async function stylesPopup() {
    const { callGenericPopup, POPUP_TYPE, POPUP_RESULT } = SillyTavern.getContext();
    // What this chat draws, the most recent first, each object by its own class: a memo, not also paper.
    const classes = STYLE_ROWS.filter(row => !row.way && row.key !== 'text');
    const seen = [...new Set([...document.querySelectorAll('#chat .custom-eye')].reverse().filter(node => !node.parentElement.closest('.custom-eye'))
        .map(node => classes.filter(row => node.matches(row.selector)).sort((a, b) => b.depth - a.depth)[0]).filter(Boolean))];
    if (inChat(CALLOUT_ROW)) seen.push(CALLOUT_ROW);
    let chosen = seen[0] ?? ROW.document;
    const open = new Set(['styles']);
    // Your styles and the ones this chat's messages define, each line kept by name so it stays the same one.
    const styleItems = new Map();
    const styleItem = (name, where) => {
        const key = `style:${where}:${name}`;
        if (!styleItems.has(key)) styleItems.set(key, { key, name, where, label: name, uses: [] });
        return styleItems.get(key);
    };
    const itemsFrom = where => [...stylesFrom(where).keys()].map(name => styleItem(name, where));
    const chooseStyle = (name) => {
        chosen = name ? styleItem(name, 'saved') : itemsFrom('saved')[0] ?? ROW.document;
        open.add('styles');
        draw();
    };
    const NEW_STYLE = { key: 'new-style', label: 'New style…', uses: [], act: () => {
        const name = freeName('new-style');
        saveStyle(name, '');
        chooseStyle(name);
        editor.querySelector('.eyemessage-style-name').select();
    } };
    const styleFolders = () => {
        const chats = itemsFrom('chat');
        return [{ key: 'styles', label: 'Your styles', rows: [...itemsFrom('saved'), NEW_STYLE] },
            ...(chats.length ? [{ key: 'chat-styles', label: 'Styles from this chat', rows: chats }] : [])];
    };
    const reveal = (row) => {
        ancestors(row).forEach(key => open.add(key));
        for (const folder of FOLDERS) if (folder.rows.includes(row)) open.add(folder.key);
    };
    reveal(chosen);

    const tree = el('div', { className: 'eyemessage-tree', role: 'tree', ariaLabel: 'Kinds of object' });
    const editor = el('div', { className: 'eyemessage-editor' });
    const head = el('div', { className: 'eyemessage-popup-head' });
    const body = el('div', { className: 'eyemessage-popup' }, head, el('div', { className: 'eyemessage-panes' }, tree, editor));

    const flip = (key) => { if (!open.delete(key)) open.add(key); drawTree(); };
    // A line of the tree: a class, which opens its editor, or a folder, which only folds. Below it, what it holds.
    const holds = item => item.rows ? item.rows.includes(chosen) : chosen !== item && ancestors(chosen).includes(item.key);
    const line = (item, depth, folds = true) => {
        const folder = !!item.rows;
        const under = !folds ? [] : folder ? item.rows : item.key === 'text' || item.way ? [] : kindsOf(item);
        const shut = !open.has(item.key);
        const toggle = el('span', { className: `eyemessage-twisty${under.length ? ` fa-solid fa-chevron-${shut ? 'right' : 'down'}` : ''}` });
        if (under.length) toggle.addEventListener('click', (event) => { event.stopPropagation(); flip(item.key); });
        const set = !folder && isSet(item);
        const node = el('div', { className: `eyemessage-node${folder ? ' eyemessage-folder' : ''}${item === chosen ? ' eyemessage-chosen' : ''}${shut && under.length && holds(item) ? ' eyemessage-holds' : ''}`, role: 'treeitem', tabIndex: -1,
            title: set ? `${labelOf(item)}: has its own, for ${level === 'chat' ? 'this chat' : 'every chat'}` : folder ? '' : labelOf(item) },
        toggle, el('span', { textContent: folder ? item.label : labelOf(item) }), set ? el('span', { className: 'eyemessage-dot', textContent: '●' }) : '');
        if (under.length) node.setAttribute('aria-expanded', String(!shut));
        // The chosen line is selected in the tree proper; its copy under In this chat is a shortcut.
        if (item === chosen && folds) node.setAttribute('aria-selected', 'true');
        node.setAttribute('aria-level', String(depth + 1));
        node.dataset.depth = String(depth);
        node.style.paddingLeft = `${0.3 + depth * 1.1}em`;
        const act = () => { if (item.act) item.act(); else if (folder) flip(item.key); else { chosen = item; draw(); } };
        node.addEventListener('click', act);
        node.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); act(); }
            else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const nodes = [...tree.querySelectorAll('.eyemessage-node')];
                const at = nodes.indexOf(node);
                // Right opens a line, then goes into it; left shuts it, then goes up to the line that holds it.
                if (event.key === 'ArrowRight' && under.length && shut) return flip(item.key);
                if (event.key === 'ArrowLeft' && under.length && !shut) return flip(item.key);
                const to = {
                    ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: nodes.length - 1,
                    ArrowRight: under.length ? at + 1 : at,
                    ArrowLeft: nodes.slice(0, at).findLastIndex(other => Number(other.dataset.depth) < depth),
                }[event.key];
                nodes[to]?.focus();
            }
        });
        return [node, ...(shut ? [] : under.flatMap(kind => line(kind, depth + 1)))];
    };
    const heading = text => el('div', { className: 'eyemessage-group', role: 'presentation', textContent: text });
    const drawTree = () => {
        const top = tree.scrollTop;
        const focused = [...tree.querySelectorAll('.eyemessage-node')].indexOf(document.activeElement);
        tree.replaceChildren(
            ...(seen.length ? [heading('In this chat'), ...seen.flatMap(row => line(row, 0, false)), heading('All')] : []),
            ...[...TREE, ...styleFolders()].flatMap(item => line(item, 0)));
        tree.scrollTop = top;
        // One stop for Tab in the tree: the chosen line, else the one that holds it; arrows move within.
        const nodes = [...tree.querySelectorAll('.eyemessage-node')];
        (nodes.find(node => node.getAttribute('aria-selected')) ?? nodes.find(node => node.classList.contains('eyemessage-holds')) ?? nodes[0]).tabIndex = 0;
        // The keyboard keeps its place in the tree as it is drawn again.
        if (focused >= 0) tree.querySelectorAll('.eyemessage-node')[focused]?.focus({ preventScroll: true });
    };
    // select2 keeps state on each list it draws; let it go before the lists are drawn again, and when it closes.
    const release = (within = editor) => { if (globalThis.jQuery?.fn?.select2) globalThis.jQuery(within).find('select').filter((_, node) => globalThis.jQuery(node).data('select2')).select2('destroy'); };
    const confirm = async question => await callGenericPopup(question, POPUP_TYPE.CONFIRM) === POPUP_RESULT.AFFIRMATIVE;
    const drawEditor = () => {
        // Where the keyboard was, counted before select2 lets go of its boxes.
        const stops = () => [...editor.querySelectorAll('input, select, textarea, .select2-selection, .menu_button')];
        const focused = stops().indexOf(document.activeElement);
        release();
        if (chosen.where) return editor.replaceChildren(...styleEditor(chosen, { parent: body, release, choose: chooseStyle, confirm }));
        const drawn = probeAll([chosen]).get(chosen.key);
        editor.replaceChildren(
            el('h3', { textContent: labelOf(chosen) }),
            el('small', { className: 'eyemessage-note', textContent: reach(chosen) }),
            sampleNode(chosen, true),
            ...(chosen.key === 'callout' ? calloutControls(draw, drawn) : chosen.uses.filter(use => use !== 'columns' || !isWritten(chosen.key)).map(use => control(chosen, use, draw, drawn, body))));
        // A reset that is gone hands the keyboard to the control beside it.
        if (focused >= 0) { const all = stops(); (all.slice(0, focused + 1).reverse().find(node => !node.hidden && node.offsetParent) ?? all[0])?.focus({ preventScroll: true }); }
    };
    const draw = () => {
        // A style of your own is for every chat; a chat has its own by defining it in a message.
        head.replaceChildren(el('h3', { textContent: 'Styles' }), ...(chosen.where ? [] : [levelSwitch(draw)]));
        drawTree();
        drawEditor();
    };
    draw();
    await callGenericPopup(body, POPUP_TYPE.TEXT, '', { wide: true, large: true, okButton: 'Done' });
    release();
    // Closed with the CSS box still in use, what was typed there is drawn now.
    if (chosen.where) redrawChat();
}

function addPanel() {
    const host = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!host) return () => {};
    const looks = el('div', { className: 'eyemessage-row' },
        el('div', { className: 'menu_button menu_button_icon', title: 'Fonts, sizes and colours for each kind of object, for every chat or this one, and styles of your own.' },
            el('i', { className: 'fa-solid fa-palette' }), el('span', { textContent: 'Edit styles…' })));
    looks.firstChild.addEventListener('click', stylesPopup);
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
    const motionSelect = el('select', { className: 'text_pole eyemessage-motion' },
        ...Object.entries(MOTIONS).map(([value, textContent]) => el('option', { value, textContent })));
    motionSelect.addEventListener('change', () => {
        scope().ext.motion = motionSelect.value;
        applyPicks();
        SillyTavern.getContext().saveSettingsDebounced();
    });
    const share = el('input', { type: 'checkbox' });
    const header = el('div', { className: 'inline-drawer-toggle inline-drawer-header' },
        el('b', { textContent: '👁️‍🗨️ EyeMessage' }),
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
                el('label', { title: 'How much blink, pulse and flicker move, in every chat. If your system asks for reduced motion, nothing moves either way.' },
                    el('span', { textContent: 'Motion' }), motionSelect),
                looks,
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
        motionSelect.value = motion();
        share.disabled = !s.key;
        where.textContent = s.kind === 'none' ? 'Open a chat.'
            : s.kind === 'character' ? `Shared by all of ${s.title}'s chats.`
                : 'Kept in this chat.';
        fillPanel(body);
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
