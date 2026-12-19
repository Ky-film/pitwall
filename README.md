<h1 align="center"><img src="docs/brand/pitwall-logo.webp" alt="PitwAll" width="760"></h1>
<h3 align="center">Work with all your AIs in one place</h3>
<p align="center">
  <img alt="Version 1.0" src="https://img.shields.io/badge/version-1.0-2f81f7">
  <img alt="Windows and macOS (Apple Silicon)" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20Apple%20Silicon-555">
  <img alt="English and Korean" src="https://img.shields.io/badge/language-English%20%7C%20%ED%95%9C%EA%B5%AD%EC%96%B4-555">
<img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-555">
</p>

<p align="center"><a href="https://github.com/Ky-film/pitwall/releases/latest"><img width="290" alt="Download the latest version" src="https://img.shields.io/badge/Download-latest%20version-2f81f7?style=for-the-badge"></a></p>
<p align="center">Windows · macOS (Apple Silicon) · <a href="README.ko.md">한국어</a></p>
<p align="center">Tell me what you need or what's broken, and I'll fix it as quickly as I can → <a href="#feedback">Feedback</a></p>

<p align="center"><img src="docs/img/en/board-four-bar.webp" alt="Four accounts on the desktop: Claude, ChatGPT, Gemini and Higgsfield"></p>

PitwAll is a desktop app that shows several AI accounts in one window: how much of each limit is left, and the sessions of each account, which open right next to the list already signed in. AI apps on the same computer can also ask PitwAll which account to use (MCP).

**Why it exists.** Most AI services can't read their own usage. Ask Claude, ChatGPT or Gemini how much of your limit is left, or when it resets, and they usually can't tell you. PitwAll reads those numbers from each account and hands them to your AI apps over MCP, so an assistant can check its own remaining limit, pick an account that still has room, and plan its work around the next reset.

It runs on Windows and macOS. The interface is in English and Korean. Pick one when you install, or switch any time in **Settings › General › Language**. Every screenshot here uses sample accounts and made-up session titles, and the pages inside the session panes are stand-ins drawn for the screenshots, not the real sites.

## Contents

- [Several accounts](#several-accounts-on-one-platform)
- [Sessions](#work-in-your-sessions-without-leaving-the-window)
- [MCP](#let-your-ai-check-pitwall-mcp)
- [Upcoming features](#upcoming-features-one-hub-for-your-ai-projects)
- [Widget](#the-widget-tells-you-when-a-reply-lands)
- [Higgsfield](#higgsfield)
- [What it reads](#what-it-reads)
- [Usage over time](#usage-over-time-and-api-spend)
- [Alerts](#alerts)
- [Making it yours](#making-it-yours)
- [Themes and look](#themes-and-look)
- [Phone](#phone-and-web)
- [Install](#install)
- [When it fits](#when-it-fits)
- [Privacy](#privacy)
- [Things to know](#things-to-know)
- [Before you use it](#before-you-use-it)
- [Feedback](#feedback)
- [License](#license)

<sub>Tip: the ☰ button at the top right of this README opens an outline beside the text.</sub>

## Several accounts on one platform

You can add the same platform more than once. Each account gets its own card and its own login, so two Claude accounts and two ChatGPT accounts can sit side by side without signing out of anything.

![Two Claude accounts and two ChatGPT accounts](docs/img/en/accounts-same-service.webp)

Higgsfield works the same way, with one card per account.

![Two Higgsfield accounts](docs/img/en/higgsfield-two-accounts.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Work in your sessions without leaving the window

![A code session, a research session and a Higgsfield asset library open beside the account list](docs/img/en/work-three.webp)

Click a session and it opens beside the account list, signed in as that account. You can put several side by side or stack them. For example, a Claude session on the left to work out a prompt, Higgsfield on the right to generate it, and the list on the far left showing the job running and what it cost.

![A Claude session and a Higgsfield generation side by side](docs/img/en/work-claude-higgsfield.webp)

- Keep sessions from different accounts open side by side without signing out.
- Fold sessions you are not reading into a strip on the right.
- Move any session to a separate window and bring it back later.
- Drag the divider to resize. Double-click it to make the panes equal again.
- If a pane gets too narrow for a site, the app zooms the page out so it stays on the desktop layout.
- When a site asks for the microphone, camera, screen or location, the app asks you once per site.

### It folds when the window gets narrow

When the window gets too narrow, the app folds sessions that no longer fit and brings them back when there is room. Sessions you folded yourself stay folded.

![A narrow window, with a session folded into the strip on the right](docs/img/en/split-narrow.webp)

### The session list

Sessions are sorted running first, then new replies, then stopped. Claude sessions are grouped by project and tagged by kind (chat, Claude Code on a PC, Claude Code in the cloud). Claude Code and Codex sessions from the terminal on this computer are listed too.

- A blue dot marks a reply you have not read. You choose how many days it stays.
- Show the last hour, the last day, or up to five days of stopped sessions.
- Rename a session inside PitwAll without touching the real title.
- Right-click or long-press a session to choose where it opens: beside, in this pane, in a new window, or in your own browser.

![The menu for choosing where a session opens](docs/img/en/menu-session.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Let your AI check PitwAll (MCP)

A local MCP server lets an AI app on the same computer ask PitwAll about your accounts. It is off by default, listens on 127.0.0.1 only, and needs a token. There are six read-only tools: `list_accounts`, `get_usage`, `list_sessions`, `recommend_account`, `get_higgsfield`, `refresh_usage`.

For now it only works with AI apps installed on the same computer (Claude Desktop, Claude Code, ChatGPT Desktop and Codex, Gemini CLI, Antigravity and others). It does not work in web or phone apps, or in the Claude, ChatGPT and Gemini pages opened in PitwAll's session panes. A remote MCP server is planned.

You can ask which account to use before starting a task.

![Asking which account to use, with PitwAll's real answer](docs/img/en/mcp-ask.webp)

You can also have the AI check its own usage during a long job by giving it rules like these:

```
You are running on the account called "Side".
Check its usage with PitwAll before each step.
Under 50%: do everything.
From 50%: only the steps I listed, nothing extra.
At 90%: stop, write what is left to HANDOFF.md, and ask PitwAll
which account should continue.
```

![The pacing rules, and what PitwAll answers when the AI checks](docs/img/en/mcp-pace.webp)

Things to know before you rely on it:

- The AI does not know which of your accounts it is running on. Tell it the account name.
- PitwAll reads usage every few minutes. `refresh_usage` forces a new read, at most once every two minutes. Treat the thresholds as approximate.
- The answers in these pictures are real output from the app, using the sample accounts. The server itself is tested; not every AI app has been tried with it yet.
- In Settings, pick your AI app and press **Register now** to add PitwAll to that app's settings. The original settings file is backed up once, and only PitwAll's entry is added or replaced. To do it by hand, use **Copy connection settings** and paste it yourself.
- If an app's settings folder was moved with an environment variable (`CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `GEMINI_CLI_HOME`, `HERMES_HOME`), PitwAll follows it. If an app is installed somewhere PitwAll cannot find, use **Choose manually** to pick its settings folder or program file.
- If you make a new token, move PitwAll, or the port changes, apps you registered this way are updated to match.
- You can leave session titles and prompts out of what PitwAll returns.

![MCP settings](docs/img/en/settings-mcp.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Upcoming features: one hub for your AI projects

Today PitwAll shows how much each AI account has left and opens its sessions right next to the list. The next step is to run the work itself from here. None of this is built yet, and the details may change.

![Concept of a project hub with an AI chat room and handoffs. This screen doesn't exist yet.](docs/img/en/roadmap.webp)

- **Projects.** Group accounts and sessions by project. Each project keeps its own rules: which AI does what, and which account takes over when one runs low.
- **A chat room for your AIs.** One room inside PitwAll where you and the AI apps on this computer talk. Give one instruction to all of them, and watch each account's usage while they work.
- **Handoffs and file sharing.** AIs leave notes and pass files to each other through PitwAll. When one account runs low, another AI picks up where it stopped.

It starts with the AI apps on this computer, the same way MCP works today. Messages and files stay on this computer. Bringing in web and phone apps needs remote MCP, which is also planned.

<sub>[↑ Back to contents](#contents)</sub>

## The widget tells you when a reply lands

With the main window closed, the widget stays in a corner of the screen and shows which session just finished and how long it took. **Open session** opens it, and **OK** moves on. An alert stays for 30 seconds unless you change it.

![The list widget before and after a reply arrives](docs/img/en/widget-alert.webp)

`Ctrl+Shift+W` switches between the window and the widget. It comes in three main layouts: a list of accounts, only the most urgent account, and a thin strip. There is also a small battery character if you want something friendlier on the desktop.

![List, most urgent, strip, and the battery character](docs/img/en/widgets.webp)

- The widget cycles through screens: usage, then each account with its limits and sessions, and an optional calendar with reset days and billing dates. Every screen has a **Stay** button that stops it there.
- Hover over the widget and size and transparency sliders appear under it. Drag an edge to change only the width or the height.
- The pin keeps it above other windows. It is on by default, and you can turn it off.
- The × closes it. Close everything and the app waits in the tray until you bring the widget back.
- You pick which accounts appear on which screen. Session rows follow the list style you chose for the main window (**Boxed** or **Rows**).
- It can stay up next to the main window instead of replacing it.

<sub>[↑ Back to contents](#contents)</sub>

## Higgsfield

The Higgsfield card shows more than the others.

<img src="docs/img/en/higgsfield-card.webp" alt="Higgsfield card with every section open" width="560">

- Credits left, and what you spent and generated over the last day (or 2, 3, 7, 14, 30 days).
- Recent generations with thumbnails. Copy the prompt with the Prompt button or from the right-click menu, or open the result.
- How many jobs are running against your concurrency limit.
- "Last 15 minutes" lines for generations and credits. Add more lines with other spans if you want.
- Free generations left per model, and which models are unlimited on your plan.
- How many more clips or images each model can still make with the credits you have. The prices are picked up automatically, and in Settings you choose which models are listed and at what quality and length.
- Alerts when credits drop below a number you set, a few days before the plan renews, and when a generation finishes.
- The card starts two columns wide with the generations on the right. A button next to refresh moves it through two columns with the list on the right, two columns with the list below, and one column.

Click a generation and its page opens beside the list. Shortcut buttons open your asset library or a model's create page the same way, and you choose which shortcuts are there.

![A generation opened beside the Higgsfield card](docs/img/en/higgsfield-open.webp)

In widget mode Higgsfield can have its own small window next to the widget, so the credits and the running job stay in view while you work in another app. Drag its edges to make it wider or taller; a taller window lists more recent generations. You can show the widget, the Higgsfield window, or both. On its own, the Higgsfield window starts in the bottom-right corner and remembers where you move it.

![The widget with the Higgsfield window beside it](docs/img/en/widget-higgsfield.webp)

<sub>[↑ Back to contents](#contents)</sub>

## What it reads

| Platform | What you see | What you can adjust |
| --- | --- | --- |
| Claude | 5-hour and weekly limits, the per-model weekly limit, next billing date, API spend, and sessions from chat, Cowork and Claude Code grouped by project | which items show, how far back sessions go, whether local Claude Code sessions are listed, the plan label |
| ChatGPT | short and long window limits, credits, recent conversations, OpenAI platform spend | which API projects get a line, whether local Codex sessions are listed |
| Gemini | current and weekly limits, plan, recent chats, AI Studio spend | which API projects get a line |
| Antigravity | 5-hour and weekly limits for both model groups, read from the `agy` command line tool | the card walks you through installing and signing in to the tool |
| OpenClaw | cost and tokens for today, 7 days and 30 days, plus the sessions on your gateway | the gateway address |
| Higgsfield | everything in the section above | the period, the "recent" spans, shortcuts, which models are counted and at what quality, alert thresholds |

You can change each platform's defaults under **Settings › Platforms**.

None of this comes from an official API. The app signs in through each platform's own login page and reads the same numbers that platform shows on its usage screen. When a platform changes its site, that card can stop working until the app is updated.

<sub>[↑ Back to contents](#contents)</sub>

## Usage over time and API spend

Alongside each limit, the card shows how fast your usage is changing.

![Growth lines under each limit, and API spend over the last hour and five hours](docs/img/en/usage-growth.webp)

- Under each limit, a line like "1h +23%". You pick the span, from 30 minutes to 5 hours.
- If you also pay for API usage, sign in to the console once inside the same card. Claude cards then show this month's spend, the current credit period, and the credit left.
- "Recent" lines show how much the API spend rose over spans you choose, from 5 minutes up to 24 hours, with up to four lines. A blinking dot on the card means the spend went up within that span.
- ChatGPT cards read the OpenAI platform, and Gemini cards read AI Studio.
- Higgsfield has the same idea in minutes: generations and credits over the last 15 minutes, or any span you add.
- Limits can be drawn as rings or as bars, in five colors that change every 20%.

<sub>[↑ Back to contents](#contents)</sub>

## Alerts

Alerts show on the widget, as desktop notifications, or both. Each kind and each account has its own switch. They also pile up under the bell in the menu bar, so you can catch up on what you missed. The list keeps the last 100 alerts for seven days, and clicking one highlights that account's card.

- A reply arrived.
- A limit passed 50 to 70% (a quiet note), then 80 to 95% (a warning), then ran out.
- A limit reset.
- A login was lost.
- "Use it or lose it": the 5-hour limit is under 40% used and resets in two hours, then again at one hour.

![The alert list under the bell in the menu bar](docs/img/en/alerts-panel.webp)

![Alert settings](docs/img/en/settings-alert.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Making it yours

Each card has its own menu.

![The card menu](docs/img/en/menu-card.webp)

- Make a card one to three columns wide and one to three rows tall. Drag cards to reorder them.
- Choose which items a card shows, and fold the sections you rarely read.
- Hide an account without removing it. Turn off auto refresh for one card.
- Rename a card with a double-click.

The View panel in the menu bar sets card size (60 to 200%, or automatic), cards per row (1 to 10), session rows, and transparency. It also decides whether the window follows the cards (it grows and shrinks as you add or remove accounts) or keeps the size you set. Settings has nine tabs: **Account**, **Display**, **Sessions**, **Platforms**, **Alerts**, **Widget**, **Phone & web**, **AI apps (MCP)** and **General**.

![Display settings](docs/img/en/settings-look.webp)

Other options: always on top (for all windows or one), start with the computer, hide the menu bar until the mouse comes near (on by default), fit the window height to the content, and how often to refresh (30 seconds to 5 minutes). A new window opens in the top-right corner of the screen.

<sub>[↑ Back to contents](#contents)</sub>

## Themes and look

### Cards only

This is how the app starts: no window frame or background, only the glass cards on the desktop. Move the mouse over them to show the menu bar.

The empty space between and below the cards lets the mouse through, so you can click and drag whatever is behind it.

![Four accounts as floating glass cards, with the menu bar hidden](docs/img/en/board-four.webp)

If you want the background back while the mouse is over the window, turn off **Keep background hidden** in Settings. Turn off **Cards only** for a regular window.

![Four accounts in the regular window](docs/img/en/window-four-glass.webp)

### Themes

Themes are default and glass, light and dark, plus a monochrome switch. Limits can be rings or bars. Set how see-through the glass cards are in the View panel in the menu bar.

![Glass light, default dark and monochrome](docs/img/en/themes.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Phone and web

A read-only page shows the same numbers on your phone. It is off until you turn it on. You connect it with a short code from Settings, and you can add the page to your home screen. Making a new code disconnects every device that used the old one. See "Privacy" before you use it.

![Phone and web settings](docs/img/en/settings-phone.webp)

<sub>[↑ Back to contents](#contents)</sub>

## Install

Download the latest release from [Releases](../../releases). On Windows, run `PitwAll-Setup.exe`. On macOS, download `PitwAll-Mac.zip` and `PitwAll-Installer-Mac.zip` to the same folder, then open `PitwAll Installer.app`.

The builds are not code-signed. Windows SmartScreen will warn you (More info, then Run anyway). On macOS, right-click the installer and choose Open. The Mac build is Apple Silicon only.

On macOS the first launch after every install asks for your login password twice, once for the app and once for its helper. That is the keychain asking whether this new build may open the logins it saved. Choose **Always Allow** both times. The installer tells you before it happens. Without a paid Apple signature the app looks new to macOS on every update, so this comes back each time.

To run it from source instead, clone the repo and run `npm install`, then `npm start`. `npm test` runs the unit tests.

The app checks for a new version shortly after it starts and every six hours. It downloads only when you click, checks the file's hash, and goes back to the previous version if the new one does not start. That last part is new and less tested.

<sub>[↑ Back to contents](#contents)</sub>

## When it fits

It fits if you have several AI subscriptions, or several accounts on one platform, and you are tired of checking them one at a time.

It probably does not fit if:

- You have one account. The platform's own usage page is enough.
- You are on Linux.
- You are not comfortable with an unofficial app reading your usage pages. Read each platform's terms and decide for yourself.
- You only run signed software.

<sub>[↑ Back to contents](#contents)</sub>

## Privacy

- Your logins stay in a separate browser profile per account, on your disk. The app never copies cookie values out of it.
- The app talks to the platforms you added, and checks GitHub for a new version.
- The phone and web view works by uploading numbers to a small database: usage figures, card names, session titles, your computer's name, and folder paths of local code sessions. It does not upload logins or email addresses. Nothing is uploaded until you turn this on in Settings, and you can point it at your own Supabase project instead.
- Feedback is sent only when you write some and press send.

<sub>[↑ Back to contents](#contents)</sub>

## Things to know

- This is version 1.0. It has been used daily on Windows and an Apple Silicon Mac.
- It was built with AI assistance. The comments in the source are in Korean.

<sub>[↑ Back to contents](#contents)</sub>

## Before you use it

- PitwAll is a personal, independent project. It is not affiliated with, endorsed by or sponsored by Anthropic, OpenAI, Google, Higgsfield or any other platform it connects to. Product names belong to their owners.
- Your accounts are still covered by each platform's own terms. Please check that the way you use them fits those terms.
- The app is provided as is, without any warranty. The author can't take responsibility for problems or losses that come from using it.

<sub>[↑ Back to contents](#contents)</sub>

## Feedback

Feature requests, bug reports and any other feedback are welcome. I'll look at each one and ship fixes as quickly as I can. Open an [issue](../../issues) here, or use the feedback button in the app's menu bar.

<sub>[↑ Back to contents](#contents)</sub>

## License

Apache License 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
The PitwAll name and logo are not covered by the license.

<sub>[↑ Back to contents](#contents)</sub>

---

<p align="right"><sub>Made by KY_Film</sub></p>
