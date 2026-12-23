---
slug: 2026-chronicling-my-projects-and-discoveries-with-ai
title: "Chronicling My Projects and Discoveries With the Help of AI"
date: 2026-12-22
authors:
  - name: Zach Cutler
tags: [ai, agentic-ai, project]
description: "How I use AI to explore ideas, work through my projects, and share what I discover along the way."
keywords: [AI, software development, technical writing, engineering retrospectives, coding agents, development workflows]
---

![Workspace with code, an AI conversation, infrastructure diagrams, and project notes](./projects-and-discoveries-hero.png)

One of the reasons I started this website was to have a place to chronicle the projects I work on and the things I discover along the way. I might be setting up new infrastructure, automating something I've been doing manually, or exploring a different way of building an application. Frequently, I'll have an AI agent working through those things with me.

I learn quite a bit through that process. By the time I've worked through a solution, tested it, and gotten it into production, there is often an entire conversation behind how I got there. With the help of AI, I can revisit that experience and turn it into an article that captures what I built, what I discovered, and what I learned.

<!-- truncate -->

## Exploring Ideas and Working Through Solutions

I generally start with an idea of what I want to accomplish. Sometimes I have a pretty good idea of how I want to implement it. Other times, I know what problem I have and need to work out what the solution should look like.

This is where I frequently bring AI into the process. I'll explain what I'm trying to accomplish, describe my existing setup, and talk through the options. I'll ask questions about an approach, challenge suggestions, bring up concerns, and work through the details until I feel comfortable with the direction we're taking.

That conversation can change quite a bit as I learn more. An approach that looks great on paper might be too complicated to maintain, require more resources than I have available, or conflict with another part of my existing setup. Sometimes AI will bring something to my attention that I hadn't considered. Sometimes I'll know enough about my environment or requirements to steer it in a different direction.

Once we have a direction, we move into implementation. AI might help me write code, configure a service, diagnose an error, or review a change. I still need to understand the decisions being made because I'm the one who will be maintaining the solution afterward.

## Learning Through Implementation

There's usually quite a bit that happens between coming up with a solution and having something I'm happy to use in production.

I work through the implementation, test it, fix whatever comes up, and eventually get it deployed. Sometimes putting it into actual use reveals another problem or gives me a reason to revisit an earlier decision. All of that becomes part of the story behind the article.

My GitHub Actions runner setup is a good example. I originally built a [small runner fleet on a Mac mini](https://zachcutler.me/blog/2026-macos-github-actions-runner-fleet). Over time, I revisited that setup and ended up running [one disposable runner with Tart](https://zachcutler.me/blog/2026-ephemeral-github-actions-runners-with-tart), with GitHub-hosted runners available as a fallback. Both approaches have their own articles on this site, and the original article links to the newer solution.

If you're working through something similar, knowing why I changed direction can be just as helpful as seeing how to configure the final version.

## Turning the Experience Into a Guide

Once I've worked through a problem and have a solution worth sharing, I'll use AI to reflect on the work we did. Sometimes that becomes a step-by-step guide. Other times, I might want to write about a tool I discovered, a decision I made, or a lesson I took away from the project.

When the AI has been involved throughout the process, it already has a lot of the context I would otherwise have to reconstruct from scratch. Depending on the conversation and project, that can include the code we wrote, the decisions we discussed, the errors we encountered, and the changes we made along the way.

I'll ask it to work back through that information and help me answer a few questions.

- What was I originally trying to accomplish?
- Why did I end up choosing this approach?
- What are the steps someone else would need to follow to set it up?
- What problems did I encounter that would be helpful for someone else to know about?
- Are there any assumptions about my own environment that I need to explain?

The order in which I figured things out is often different from the order in which I would explain them to someone else. I might have spent an afternoon debugging an issue that can be avoided entirely by configuring something correctly at the beginning. AI helps me organize that experience into a walkthrough while preserving the reasoning and lessons behind it.

## Reviewing and Publishing the Article

With a draft in hand, I can work with AI to refine the article. I look at whether it accurately describes what I built, whether the examples match the actual implementation, and whether someone unfamiliar with my project would be able to follow it.

Sometimes I'll add screenshots, diagrams, code examples, or links to documentation to help explain a particular part of the setup. I'll also generalize details specific to my own environment so the guide can be applied to someone else's project.

There's a lot of back-and-forth during this part of the process too. I'll read through the draft, ask AI to rework a section, read through it again, and sometimes realize that I want to take the article in a different direction. I might remember something important that we left out or decide that something needs a better explanation or a screenshot. The [18 commits for my Komodo deployment article](https://github.com/linkofdarkness/zach-cutler-website/pull/54/commits) are a good example of how an article evolves through several rounds of editing with AI.

This website is built with Docusaurus, so the articles themselves are Markdown files that are publicly available in a [GitHub repository](https://github.com/linkofdarkness/zach-cutler-website). That makes it easy to use the same development tools I already work with to write, review, update, and publish them. As my projects evolve, I can go back and update an existing article or write a follow-up about what changed.

## Keeping a Record of What I Learn

I've solved plenty of interesting engineering problems over the course of my career that I never got around to writing about. By the time something is working, I'm usually ready to move on to the next problem.

Having AI help me turn the work I've already done into an article makes it a lot easier to keep a record of those experiences. Over time, this website becomes a chronicle of the projects I've worked on, the technologies I've explored, and how my approach to solving problems has evolved.

My hope is that anyone working through a similar problem can benefit from the time I've already spent on it. I also enjoy being able to look back on these projects myself and see how much I've learned, how my thinking has changed, and what I might want to explore next.
