# EyeMessage

A SillyTavern extension that draws the things characters send and read as the things themselves: phone texts, app
messages, emails, live chats, letters, receipts, books, signs and the screens of a game-like System.

The model writes a few short tags, and EyeMessage draws them when the message is shown. The chat keeps the plain
tags, so the model spends no tokens on HTML or CSS, and you can switch the extension off at any time and still read
every message.

## What it draws

- **Texts and app messages**, as bubbles on a panel, one panel to a conversation. Each sender keeps a colour of their own, a group chat carries its name, and your own messages are drawn as sent.
- **Emails**, with the sender, the subject, attachments with an icon for their kind, and a reply chain on one card.
- **Live chats**: a stream's chat, a guild channel, a party's whispers.
- **Paper**: letters and notes, handwritten, typed or printed, memos, receipts on a till roll, aged parchment, invitations, poems, and pages of a book with a running head, footnotes and page numbers, two pages side by side as an open book shows them. A letterhead is printed and a signature signed, whatever wrote the rest.
- **Signs**: chalkboards, whiteboards, brass plaques, gravestones, neon.
- **Screens**: a terminal, a ship's dashboard, a game's status window or HUD, with gauges, bars and rings, alerts that pulse, and sections laid out by what they hold.

The model chooses what to draw and names it in its own words, so a model that writes `<receipt>` or `<notice>` gets a receipt or a notice. Inside any of these, Markdown works as you would expect: bold, italics, lists, headings, quotes, tables, and GitHub's callouts for a note, a tip or a warning.

For the full list of tags and how to restyle them, see the [reference](REFERENCE.md).

## Install

In SillyTavern, open **Extensions → Install extension** and paste this repository's address.

It needs a SillyTavern build that has the message formatter hook (`getContext().messageFormatter`, added in SillyTavern PR #5652).

## Telling the model

EyeMessage tells the model how to write these tags, in the system prompt. To stop that for a chat, open the **EyeMessage** drawer in the Extensions panel and untick **Instruct the model**. It is on by default.

Under it is one box per kind of object: texts, app messages, live chats, emails, letters and documents, signs and screens. The model is told only about the kinds that are ticked, so a fantasy chat need not hear about phones. All are ticked to begin with. Every kind is still drawn whether or not it is ticked.

Beside **Screens** is a **HUD example** box, off by default. When it is on, the model is also shown a screen styled like a game's interface: a starship bridge with a red-alert banner. It makes the prompt about 1,100 characters longer, and the model tends to copy what it is shown, so turn it on for chats that want that look.

## Sending your own

Type a line in your message and it becomes a text, an app message, an email or a line in a live chat when you send:

```
text Bob: running late
dm Dave on Chatter as @alice: on my way
email Frank: Invoice | see attached
chat party: ready when you are
```

Leave the name out to answer the most recent conversation of that kind: `text: on my way`. Or use a slash command such as `/sms Bob hey`, which writes the tag into the message box for you to check before you send; type `/eye` to see them all. The [reference](REFERENCE.md#your-own-messages) has every form.

## People's colours

Each person in a conversation has a colour: their bubbles, their name in an email or a live chat. The EyeMessage drawer lists everyone in the current chat's texts, app messages, emails and live chats, with a colour picker for each. Names with a picked colour come first, then the most frequent; a long list is folded. **Auto** returns a contact to their usual colour.

The first row is your own bubbles, named for the persona you are playing, blue until you pick a colour.

Someone known by several names, such as a phone contact and a handle, can be one row. Press the link button on one of them and choose who they are the same person as. All of a person's names are then drawn in one colour, and **✕** separates one again.

## App icons

Under the contacts, the drawer lists the apps in the chat, each with a box for an icon to draw before its name: an emoji, such as 📸, or a [Font Awesome](https://fontawesome.com/search?ic=free) name, such as `fa-camera` or `fa-instagram`. The button beside the box opens SillyTavern's icon picker. Leave the box empty for a plain dot.

## Styles

**Edit styles…** opens the Styles window. On the left is every kind of object, the way CSS would list them: All objects, then Paper (with letters, notes, receipts and the rest folded under it), Signs, Screens, Messages, the Ways of writing (printed, typed, till, handwritten, cursive) and Callouts. **In this chat**, at the top, lists the ones this chat has drawn, the most recent first, and the window opens on that one. A dot marks one with values of its own. At the top right, **Every chat** or **This chat** says which you are setting; this chat's values come first.

Choose a line to edit it on the right. At the top is a sample, the newest one in this chat if there is one, redrawn as you change it. Under it are only the things that object uses: its font and size, its colours, a board's frame, a screen's label font, paper's signature face, a newspaper's masthead face, a bubble's corners and tail, **Written**, which sets its fields as lines of writing or as a labelled form, and, on a form, **Columns**, which sets its short values in boxes sized to what they hold, one per line, or in 2, 3 or 4 even columns. A change shows at once; **Reset**, or the first entry in a font list, goes back to what it inherits.

What you set for a kind beats what you set for the kind above it, as in CSS: a face for Document reaches letters and memos, but a paper colour for Document does not repaint a receipt, whose paper is its own. A way of writing the model names, such as a typed letter, still comes first, and so do a message's own colours and styles.

**Your styles**, further down the list, holds looks you have made and named, for any tag to use with `class`. **New style…** starts one. Its controls set its font, colours and accent, and the **CSS** box under them holds all of it, for anything the controls do not cover. **Show on** draws the sample on a screen, a line in a screen, paper or a sign. **Duplicate** copies a style to change. **Styles from this chat** lists the ones the model has defined here; **Keep** saves one for every chat. The [reference](REFERENCE.md#your-own-styles) says how a message uses them.

Each font list shows its names in their own faces. Type to search, or type the name of any [Google Font](https://fonts.google.com) or face on your computer. Some suggested faces run small or large beside the rest, and are drawn at a matching size wherever they are used; a handwriting face brings its own line spacing.

**Privacy:** a face that is not on your computer is fetched from Google Fonts, and Google sees your IP address. Nothing is fetched for the defaults. Opening a list also asks Google for the faces its names are shown in. What Google sends is kept, so loading SillyTavern again does not ask again, and is refreshed after a month. To never contact Google, leave the lists closed, keep the defaults, and do not use styles that name web fonts.

## Size

**Display element scale** makes everything EyeMessage draws larger or smaller, as a multiple of its usual size, without changing the chat around it: for a display where the objects come out small beside text that reads fine.

## Motion

A model may ask for text that blinks, pulses or flickers, as in `class="blink"`, whether or not it was told it can. **Motion** sets how much these move, in every chat: **Full**; **Gentle**, slower and shallower, so they hint rather than pull at the eye; or **Off**, so nothing moves. If your system asks for reduced motion, nothing moves whatever this says.

## Every chat or this chat

The Styles window has **Every chat** and **This chat** at the top: your choices for every chat, or this chat's own, which come first in this chat. Your own named styles are always for every chat; a chat has its own when a message defines one of the same name.

Picked colours, aliases and app icons, this chat's styles, your accounts (for each persona you play), and the choices under **Instruct the model** belong to the chat. They are saved in the chat file, so a branch inherits them and a new chat starts blank. Tick **Share with character** to keep one set for every chat with that character instead; names used in any of those chats are then remembered in all of them.

Your styles for every chat, saved styles, the display scale and motion are kept in SillyTavern's settings, for every chat.
