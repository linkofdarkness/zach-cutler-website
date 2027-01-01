---
slug: 2027-editing-and-posting-game-clips-with-ai
title: "Editing and Posting My Game Clips With an AI Agent"
date: 2027-01-01
authors:
  - name: Zach Cutler
tags: [ai, agentic-ai, automation, project, gaming]
description: "How I turned a backlog of hundreds of Xbox game clips into a repeatable editing and posting pipeline run with an AI agent, a custom MCP server, and a strict approval gate."
keywords: [AI agent, MCP, game clips, video editing, automation, TikTok, Instagram, YouTube Shorts, Xbox Game DVR]
---

![A vertical game clip being edited and posted to three social platforms](./game-clips-hero.svg)

I have been capturing Xbox game clips for years. Every funny glitch, impossible kill, and ridiculous death got saved to OneDrive, and almost none of them ever went anywhere. By November I had 279 clips sitting in a library, and editing them one at a time by hand was never going to happen.

Over the last two months, I built a pipeline with an AI agent — Muse, from Meta — that edits those clips and posts them to Instagram, TikTok, and YouTube under [@linkofdarknessgaming](https://www.youtube.com/@linkofdarknessgaming). As of New Year's Eve, we were posting five clips a day. This article is about how that workflow actually operates: the queue, the editing template, the infrastructure I had to build so the agent could reach my files, and the guardrails that keep me in control of what gets published.

This is a follow-up to [how I chronicle my projects with AI](../2026-chronicling-my-projects-and-discoveries-with-ai/index.md) — same pattern, applied to something much less like software engineering.

<!-- truncate -->

## The Queue: Two or Three Clips at a Time

The most important design decision was not technical. It was figuring out where my judgment actually matters.

The agent works from my Recent Game Captures folder, newest first. It pulls two or three clips at a time, shows them to me, and asks one question: what makes each of these special? I answer in a sentence or two — "I fell through the map because I spawned before it loaded," "pose a question to the audience: anyone else always die at the bottom of this elevator?" — or I say skip. Then the agent does the editing, and we stay on that batch until one clip drops out, either posted or skipped, before pulling in a replacement.

That one question matters more than it sounds. Early on, the agent would watch a clip and confidently caption the wrong moment. A Warhammer clip it read as a clutch revive was actually about me running straight through people. A bow clip it framed around me being dead was really about my teammate clutching up. The agent can see the pixels, but it does not know which three seconds I saved the clip for. Asking first, before any cutting starts, fixed most of that.

Skips are permanent and recorded. If I pass on a clip, it does not get re-pitched in a later session. That sounds obvious, but an agent without memory will cheerfully offer you the same clip every week.

## The Edit Template

Every clip is vertical, and over dozens of iterations we converged on a template. It is explicitly provisional — I keep changing it based on what performs and what looks right — but the current version is:

- **Center the gameplay and zoom in on the action.** The original rule was a gentle 1.1x zoom keeping the full HUD visible. That lasted about a week. Closer to the action beats preserving edge HUD, and if the relevant content is just my character, we zoom until it is just my character.
- **Blurred gameplay fills the frame.** When the cropped gameplay does not fill the vertical frame, the background is a blurred, scaled copy of the same footage — never black bars. This also applies behind any segment that does not fill the screen.
- **The official game logo across the top**, when a clean one can be found, and a **game-relevant font** for the captions. Metal Mania for Gears, Orbitron for Halo, Rajdhani for Battlefield. Readability still wins over theme.
- **Text lives in the platform safe zones**, a little higher than looks natural in the editor, even at the logo's expense. Long final text gets stacked inside the horizontal safe zones instead of running off the edges.
- **Slow-motion replays get their audio cut by about half.** Stretched audio distortion is horrible, and nobody needs to hear it at full volume.
- **Fast-forward only through the boring middle.** A long fall through an unloaded map keeps its first and last few seconds at normal speed. I had to correct this more than once — "no, they are not" at normal speed is a sentence I have actually typed — because getting the timeline math wrong eats the payoff.
- **Captions stay short and dry, in my words.** If the agent's caption batches miss twice, it asks for my phrasing instead of guessing a third time. Sarcasm does not get explained in the post text.

Post text is deliberately simple: a caption plus five hashtags. For THE FINALS, that always starts with #thefinals and #reachthefinals. When a play has an actual story, Instagram and TikTok get a slightly longer version and YouTube stays simple.

The edits themselves are built with ffmpeg, driven by the agent. That includes fancier moves when the moment suits it — animated zoom jumps between three MVP screens, a freeze-frame zoom onto stacked teammates with a sound bite over it, a fall timer counting real seconds during a fast-forward. The agent writes the filter graphs; I direct timing, crops, and text beats, sometimes with a highlighted screenshot of the exact frame I want shown.

## Giving the Agent Access: My Own MCP Server

None of this worked until the agent could reach the clips. Attaching videos in chat was a dead end for a library this size.

So I built my own [MCP](https://modelcontextprotocol.io/) server and connected the agent to it. It exposes tools scoped to exactly what this workflow needs: search and download from Recent Game Captures, the Xbox Capture Archive, and a Social Game Clips archive folder; upload finished edits back to the archive; and delete source captures. Later I added YouTube upload tools, so finished clips go straight to my channel through the same server.

Building the server myself meant I controlled the security model, which mattered because the agent was going to hold a credential to it. Client registration lands in a pending state with no tools and a short expiry; nothing gets a token until I approve it against a Microsoft-account whitelist with an explicit tool allowlist. The agent pen-tested the first version, found dynamic client registration wide open, and later audited the code through GitHub and caught that my redirect-host allowlist shipped empty — then opened the pull request to make startup fail if it is ever empty again. That loop, where the agent attacks and then hardens the infrastructure it runs on, is one of the more interesting parts of this whole setup.

The tool list is allowlisted by exact name on the agent's side too. When I add tools to the server, I tell the agent to refresh, it schema-reviews the new tools, and only then enables them. That discipline exists because the agent once confidently told me a tool did not exist — it just had not refreshed since I deployed it.

## Posting to Three Platforms

Each finished clip goes to Instagram, TikTok, and YouTube, and each platform has a different route:

- **Instagram** publishes through the agent's connector to my gaming account, kept separate from my personal one.
- **YouTube** uploads through my MCP server's upload tools, with standing rules I set once: AI-generated flag off, paid sponsorship off, made-for-kids off, game name set, relevant playlists. Two gotchas worth knowing: titles over 100 characters failed behind a completely generic error message, and my nginx reverse proxy was capping request bodies at about 1MB while the server advertised 256MB, so uploads initially had to go up in 512KiB chunks until I fixed the proxy config.
- **TikTok** is the awkward one. I declined the official Content Posting API setup, and I will not hand my password to an agent in chat. The route that works is the signed-in session in the in-app browser on my phone, uploading through TikTok Studio. It needs my phone reachable, which is why you will see me ping "here" or "Tt" in the chat before a post goes up. A silent daily check keeps that session warm and only speaks up if it signs out.

One rule covers all three: **nothing posts without my explicit approval for that clip.** The agent can prepare everything, but "post it" comes from me, every time. The one scheduled exception was a Fortnite clip where my name was shown to the whole game in fireworks — we held it for New Year's Eve at 7pm, and even then the TikTok leg waited until I pinged from my phone.

## Verification and Cleanup

Posting is not done when an upload returns success. It is done when the clip is verified live on the actual profile grid, on all three platforms. That rule exists because the agent once reported a clip posted that was not — a title on screen is not my post until the author and grid say so. It apologized, re-checked, and deleted the bogus log entries.

Once a clip is verified everywhere, the agent deletes the source capture from OneDrive. That was my call: the archive keeps the finished edit and its caption file, and the raw capture has served its purpose. The first sweep deleted 18 sources in one day and took the library from 78 captures to 60. Skipped clips keep their sources; only posted or explicitly approved deletions happen.

## What I Have Learned

A few lessons generalize beyond game clips:

- **Ask where the human judgment is, then build the loop around it.** For me it was one sentence per clip: what makes this special. Everything downstream of that answer is execution the agent handles well.
- **Memory is a feature.** The skip list, the template, the hashtag rules, the "do not re-pitch" list — the workflow only feels smooth because the agent carries those decisions forward instead of re-asking settled questions.
- **Scope the agent's access like you would a service account.** My MCP server exposes narrow tools, registrations need my approval, and destructive actions like deletes are gated behind verification or my explicit say-so.
- **Expect the agent to be confidently wrong sometimes, and make verification cheap.** Checking the profile grid takes seconds and has caught real mistakes. So has me watching the first nine seconds of a cut and saying the fast-forward is eating the ends.
- **The bottleneck moves.** Editing used to be the slow part. Now the constraint is my review time and, occasionally, whether my phone browser is reachable for TikTok. Five posts on New Year's Eve was not an editing limit; it was a me limit.

The backlog is still deep — we are working through October captures now, with September behind them — but it is a queue with a rhythm instead of a pile. That is the whole trick, really: not automating the judgment, just everything around it.
