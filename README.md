# Console Tools

A console that is pleasant to use: your own buttons for commands, a line that knows the game, a search, and a small console on every page of the server.

Made by [Zrzur](https://zrzur.com), part of [Bloxent](https://github.com/bloxent): extensions and a new look for Pterodactyl v2.

![The console of a server with quick command buttons below it](art/page.webp)

## What you get

**Quick commands.** Buttons under the console with a name, any of the panel's icons, a colour and a group.

- Write `{player}` or any other word in braces into a command, and the button asks for it: text, number, choice or player. Players who are online are offered. A question marked "Secret" is covered while you type.
- Several commands in a row with pauses of up to an hour. The panel's worker sends them, so you may close the page. Everybody who may send commands sees what is still waiting and can cancel it.
- For you only, for everybody on this server, or given by the owner of the panel for every server of an egg (Admin, Eggs, tab Quick commands).
- Ready commands for Minecraft Java (and the allow list and permissions of Bedrock), Rust, Counter-Strike 2, other Source games (also with SourceMod), Palworld, ARK, Terraria with TShock, and FiveM or RedM.
- Order them by pulling, or with the arrow keys on the handle. Export and import as a file.

**Link buttons.** The owner of the panel adds buttons that open a web page in a new tab, such as a live map, a shop or a status page (Admin, Link buttons). An address may hold `{name}`, `{id}`, `{address}`, `{port}` and `{node}` of the server it is opened from; the values are encoded. Only `https`, only these five words, and nothing secret can be named. The name of the server or of the node cannot stand in the host part, so renaming a server never changes where a button leads. A button is for every game or only for chosen eggs. From thirteen buttons on, a line above them searches.

**The line.** Suggestions for the commands of the game with a short explanation and the values they take (Tab takes one over). Shift and Enter begins another line; all lines are sent one after the other. Arrow up brings back what you sent before, and the clock opens the whole list with the time of each, a search, a switch to remember nothing, and "Clear history".

**The output.** Search with next and previous, only warnings and errors, your own words in colour, lines hidden by a pattern (it says how many, and whether the search found something in them), times, size of the letters, copying without colour codes, full screen. It stops following when you scroll up, and "Jump to the end" brings you back.

**The small console.** A row in the menu of every page of a server, or Ctrl and the key to the left of 1. Move it, make it larger, dock it to the side or the bottom. It has the state and the power buttons and remembers its place. It never lies on the page until you open it, and everybody can switch it off in the display settings of the console. On a phone a small button in the corner opens it as a sheet from below; the button steps aside while you scroll down. It listens to the connection the panel already has and opens none of its own.

## Every feature in pictures

### Press a button to send a command

The buttons stand under the console, in groups, with their own icons and colours.

![A button asks for the player and the number before it sends](art/ask.webp)

A button that can send players out of the game asks first and shows what it will send.

![The question before a restart with three commands](art/confirm.webp)

Commands with pauses show what is still waiting, and you can cancel the rest.

![A countdown that waits for its second command, with "Cancel the rest"](art/waiting.webp)

### Make your own buttons

The page "Quick commands" lists what is for everybody on the server, only for you, and from the owner of the panel.

![The page Quick commands](art/manage.webp)

A word in braces becomes a question. You pick its kind, the name of the button, its icon and its colour.

![Editing the button that gives diamonds](art/editor.webp)

Or take ready commands for your game.

![The list of ready commands for Minecraft](art/sets.webp)

### Link buttons

Buttons that open an https address in a new tab, with the name, id, address, port or node of the server filled in. The owner of the panel makes them
under Admin, Link buttons, for every game or for some.

![The console of a server with search and link buttons under it](art/server-links.webp)

![The page Link buttons with six buttons](art/links.webp)

### Type with help

The line suggests commands of the game and says what they do.

![Suggestions while typing "gam"](art/suggest.webp)

What you sent before is kept in your browser.

![The list of commands sent before](art/history.webp)

### Find and read in the output

Search marks the hits and jumps between them.

![A search for "market" in the console](art/search.webp)

Set the size of the letters, colour your own words and hide lines you do not need.

![The display settings of the console](art/display.webp)

### Keep the console at hand on other pages

The small console opens from the corner of every page of a server.

![The small console over the file manager](art/small.webp)

### Give buttons to every server of an egg

An administrator adds them under Admin, Eggs, tab "Quick commands".

![The tab Quick commands of an egg](art/egg.webp)

### Set it up for the panel

![The Console Tools settings in the admin area](art/admin.webp)

### In Arabic and on a phone

<img src="art/arabic.webp" width="66%" alt="The console and its buttons in Arabic, from right to left"> <img src="art/phone.webp" width="26%" alt="The console in full screen on a phone">

## With Plans

With the extension Plans you decide per group of eggs whether Console Tools is there at all, how many quick commands of their own people may make on a server
(commands of the egg are not counted) and whether the small console is on the other pages. The commands you give an egg stay as they are: both apply, the
stricter wins. While it is closed the console page stays, without quick commands, and the small console is gone. Commands already on their way still go out;
they are listed above the console and can be stopped there.
Without Plans nothing changes.

## Install

You need Pterodactyl v2.

**In the panel.** Download the `.pteroext` file of the [newest release](https://github.com/bloxent/commands/releases/latest). In the admin area open **Extensions**, press **Install**,
choose the file and tick **Enable after install**. For an update do the same with the newer file; the panel asks before it replaces the old one.

**With one press.** Our page [Bloxent](https://github.com/bloxent/bloxent#install) in the admin area lists all our extensions, installs and updates them, and goes back when
you do not like a version. You bring it into the panel once.

**With one line.** [blx](https://github.com/bloxent/bloxent) is our tool for the machine the panel runs on. It installs, updates and takes back:

    blx install https://github.com/bloxent/commands

Commands with pauses need the panel's queue worker, which a normal installation already has. A pause lasts at least as long as you wrote, and longer when the worker is busy.

## Settings

| Setting | What it does |
| --- | --- |
| Lines kept in the console | 500 to 20000, usually 5000 |
| Small console on every page of a server | Shows or hides the button in the corner |
| People may make quick commands for themselves | Off: only shared ones can be made. Those that exist can no longer be sent, but their owners can still delete them. A row already waiting for its pause still goes out |

## Rights

- Seeing the buttons, pressing them and making your own needs the panel's right to send commands.
- Changing the buttons for everybody on a server needs one more right, which this extension adds to the list for subusers.
- Buttons of an egg can only be changed by administrators.

The right is checked again before each command of a row, also when the row was started earlier.

## What it watches

- A value can never bring a second command: line ends are refused, and in games where a semicolon begins the next command, semicolons and quotation marks are refused too.
- Buttons that send `stop`, `ban`, `op` or a wipe always ask first, also when only the typed value makes them dangerous. The lists are in `data/games`. They hold the commands we know, not those of every plugin: for others, switch on "Ask before sending".
- What you type into the line yourself is sent at once, `stop` too, as in the panel.
- The game is recognised by the start command, the features and the name of the egg. Only when more than the name says Minecraft may a value hold a semicolon. When it is not certain, semicolons, quotation marks and the signs of a shell are refused.
- The answer to a secret question is sent and written down nowhere: not in the tables, the activity log, the history or what others see; there it says `[hidden]`. The game itself may still print it in its console, and everybody who may read the console sees that. A secret cannot stand in a command after a pause, because it would have to be kept until then.
- Lines that look like a sign-in or hold a password (`/login`, `/register`, `rcon_password` and the like) are not remembered. The history belongs to the person who is signed in and is deleted at sign-out. When a session only runs out, it goes when somebody else uses the console in that browser. The panel's own activity log still holds every line that was typed.
- To offer the players who are online, this extension reads the output first. Only when that does not go back far enough does it ask the Players extension, at most once a minute, and that one may send `list` to the server. This browser leaves that question and its answer out of its output; other people, and the server's own log, still see them.
- Pressing twice by mistake sends once. A row that was cancelled sends nothing more.
- Do not put passwords into a button. Everybody who sees the button can read its commands, and the panel writes sent commands into the activity log of the server.

## Limits

- Suggestions and ready commands were made from public documentation and not tried with a real server of each game. Your version may know more or fewer.
- Bedrock servers get no suggestions.
- Lines from before you opened the page come from the node: at most the last 100, and without a time.
- 200 buttons for each place, 20 commands in a button, 5 rows waiting on a server.
- The panel's own activity page shows its sentences only in English. For any other language it needs the extension [Languages](https://github.com/bloxent/languages); the pages of this extension do not.

## What leaves your panel

Nothing. History, size, colours and hidden lines stay in the browser.

## Remove it

    blx remove commands

This removes the extension, its settings and all quick commands, and the panel's own console is back. Export the ones you want to keep first. Lines in the activity log stay, and so do the settings each browser keeps for itself (keys that begin with `cmdt:`).

When you switched it off first, the panel does not tell it that it is being removed, and its tables stay. Switch it on again before you remove it, or delete by hand `commands_runs`, `commands_buttons` and in `migrations` the row that ends in `create_commands_tables`. Switched off, it shows nothing and keeps its buttons.

## Build it yourself

    npm install
    blx dev

`npx vitest run tests` tests the output, `tests/panel.php` everything on a real panel.

## Made by Zrzur

This is part of [Bloxent](https://github.com/bloxent), a volunteer project by [Zrzur](https://zrzur.com), the open-source group chat for friends and communities.
Questions and wishes: the issues here, or the [Zrzur server](https://zrzur.cc/zrzur).

## Licence

[PolyForm Perimeter 1.0.0](LICENSE). Copyright (c) 2026 [Zrzur](https://zrzur.com). In plain words (the licence itself is what counts):

- You may use it for free, also on a panel you earn money with.
- You may read the code, change it for yourself, and send changes back.
- You may not sell it, sell a changed version, or offer something in its place, not even for free.
- The notice with our name stays in every copy.
- Parts that came from others keep their own licence. They are named in the file.

The source is open to read; it is not "open source" in the sense of the Open Source Initiative, because of the third point.

The line "Bloxent by Zrzur" has to stay visible. Where it is removed or hidden, the extensions of Bloxent stop until it is back. The panel, its servers and its files are not touched, and nothing is sent to us. Other changes to the code are allowed as the license says.
