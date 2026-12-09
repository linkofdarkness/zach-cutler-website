---
slug: 2026-ephemeral-github-actions-runners-with-tart
title: "Running One Disposable GitHub Actions Runner on an 8 GB Mac mini"
date: 2026-11-07
last_update:
  date: 2026-12-08
  author: Zach Cutler
authors:
  - name: Zach Cutler
tags: [github, github-actions, macos, ubuntu, dotnet, automation, devops]
description: "How an 8 GB Mac mini runs one ephemeral macOS GitHub Actions runner with Tart, why builds fall back to GitHub, and where Apple’s Linux containers fit in the original proposal."
keywords: [GitHub Actions, ephemeral runners, Tart, Mac mini, Linux, macOS, ARM64, .NET, CI]
---

![Tart for Apple Silicon](./tart.webp)

In [my earlier article about running a small GitHub Actions runner fleet on macOS](/blog/2026-macos-github-actions-runner-fleet), I put an existing Mac mini to work with a dedicated service account, separate runner directories, and a LaunchDaemon for each worker. It gave me useful CI capacity without adding another machine.

Those runners also reused their environments. Every build inherited a machine that previous builds had already touched: installed SDKs, package caches, workspaces, temporary files, and whatever else a workflow left behind. Separate directories made that manageable, but I wanted a cleaner starting point for each job and a stronger boundary between build code and the host.

My original proposal included Linux containers on the same Mac. I ended up with one disposable macOS runner because the Mac mini has 8 GB of RAM and the jobs I wanted to move could run in a single Tart VM. GitHub-hosted runners take over when the Mac is busy or unavailable.

<!-- truncate -->

## What Runs Today

The Mac mini runs one VM at a time. The macOS guest gets 5 GiB (5,120 MiB) of RAM, which leaves the rest for macOS on the host and the runner manager. My .NET service runs under a dedicated macOS account with `launchd`. It clones a prepared Tart image, boots the clone, and uses a GitHub App to request a short-lived registration token. The clone registers as an ephemeral runner in a runner group limited to the repositories that use it. After one job, the manager deletes the VM and starts a fresh one. Warm means a fresh runner is waiting for work.

The workflows probe for an available self-hosted runner before assigning the build. A hosted selector dispatches a tiny job with the Mac’s runner labels and gives it 90 seconds to finish. The selector uses the workflow’s `GITHUB_TOKEN`. The probe checks out no code and gets no token permissions. When the probe succeeds, it uses up that runner’s one job, so the actual build gets a fresh clone. If the Mac is busy, asleep, or still replacing the VM when the probe times out, the selector sends the build to GitHub-hosted infrastructure. Keeping a runner ready also lets me run the manager without an incoming webhook or public tunnel.

iOS builds fall back to `macos-26`. Android and server builds fall back to `ubuntu-latest`. The Android workflows build APKs and AABs on either OS, which took away my main reason for keeping a separate Linux runner warm.

## Why I Wanted Disposable Runners

The original fleet solved the immediate capacity problem. This iteration is about making the build environment predictable.

I want each job to start from a known image, install the dependencies declared by its workflow, execute once, and leave behind logs and artifacts rather than a modified runner. The physical Mac should host the VM manager and its infrastructure, while application builds happen inside guests.

That changes three things:

- **Lifetime:** a runner belongs to one job. Its VM is discarded afterward.
- **Isolation:** build commands modify the guest rather than the host's SDK installations or home directory.
- **Configuration:** the repository declares the SDKs, runtimes, and workloads it needs instead of relying on something I installed on the Mac months ago.

Booting a guest and preparing dependencies takes time. Keeping one fresh guest waiting moves the first boot ahead of the job. Jobs still have to prepare their project-specific dependencies, and the next guest still has to boot after a job finishes.

## The Original Proposal

### Apple’s `container` for Linux Jobs

I originally proposed running general-purpose Linux jobs such as `dotnet build` and `npm ci` in [Apple’s `container` tool](https://github.com/apple/container). It runs Linux containers in lightweight virtual machines on Apple silicon. I would still have needed to register and replace the GitHub runners, and Xcode jobs would have needed a separate macOS guest.

I set the container path aside while testing Tart as a common VM layer for both guests. The Linux prototype used an Ubuntu Tart VM. With 8 GB of RAM and Android building on the macOS guest, I left the separate Linux runner out of the day-to-day setup.

### Cilicon for macOS Jobs

[Cilicon](https://github.com/traderepublic/Cilicon) is an existing application for ephemeral macOS CI on Apple Silicon. Its focus fits the Apple build side of this problem well, and it is worth evaluating before writing a runner manager for a macOS-only workload.

My fleet also builds things that do not need macOS: backend services, web applications, and general automation. Using a full macOS image with Apple tooling for all of those jobs would allocate resources to an environment they do not require.

## The Tart Prototype With Two Images

[Tart supports creating and running both Linux and macOS VMs on Apple Silicon](https://tart.run/quick-start/). That gives me a common set of clone, start, stop, and delete operations while keeping separate guest images.

The two-image prototype was designed around GitHub webhooks. This is the path I explored before settling on warm mode.

```mermaid
flowchart TD
    A[GitHub Actions job queued] --> B[Signed workflow_job webhook]
    B --> C[.NET manager and SQLite queue]
    C --> D{Requested runner labels}
    D -->|Linux ARM64| E[Clone Ubuntu image]
    D -->|macOS ARM64| F[Clone macOS image]
    E --> G[Boot VM and register ephemeral runner]
    F --> G
    G --> H[GitHub assigns a matching job]
    H --> I[Workflow installs dependencies and runs]
    I --> J[Collect logs and stop and delete VM]
```

The manager provisions capacity. GitHub still assigns jobs to eligible runners according to their labels and runner groups. A VM created in response to one queued job is not inherently bound to that particular job; another eligible job can reach it first. The manager needs to track the runner that actually executes each job.

I prepared both guest images and confirmed that a manually registered Ubuntu runner could execute a single GitHub Actions job. That experiment gave me a way to check the runner lifecycle before automating it. The following steps describe the prototype.

## 1. Prepare Golden Images

Install Tart on the host using its documented Homebrew tap:

```bash
brew install cirruslabs/cli/tart
tart list
```

The examples use `example-ubuntu-ci` and `example-macos-ci` as image names. Substitute the names of the images you prepare.

Before following the remaining commands, create or obtain compatible ARM64 images using the [Tart image preparation instructions](https://tart.run/quick-start/#creating-vm-images), then prepare each guest with:

- A dedicated guest account and SSH access for the manager.
- Git, the GitHub Actions runner's prerequisites, and an OS-appropriate ARM64 runner distribution.
- An installed but **unregistered** runner, with no previous job workspace or registration credentials.
- A reviewed OS baseline; the macOS image also includes the selected Xcode installation and its required setup.

Substitute your guest username and SSH key path in the commands below. These examples assume the runner is installed in `~/actions-runner` inside the guest. Verify the guest’s SSH host identity before connecting.

Shut down the prepared guests before treating them as golden images. Jobs run in clones; the source images stay available for the next job. Image updates should be intentional and tested, with a way to identify which image revision a job used.

I want expensive platform setup such as Xcode in the image. Project-specific SDK selection belongs in the workflow. That keeps the image useful across repositories without turning it into a collection of every dependency every project has ever used.

## 2. Prove the Runner Lifecycle Manually

Before automating VM creation, I tested the smaller loop: clone a VM, register one runner, execute one job, and remove the VM.

On the Mac, clone the prepared Ubuntu image and start it:

```bash
tart clone example-ubuntu-ci runner-test-001
tart run --no-graphics runner-test-001
```

Leave the VM process running. In another host terminal, find the guest and connect:

```bash
tart ip runner-test-001
GUEST_USER="your-guest-user"
SSH_KEY="$HOME/.ssh/example-ci-key"
ssh -i "$SSH_KEY" "${GUEST_USER}@$(tart ip runner-test-001)"
```

In the GitHub organization's **Settings → Actions → Runners → New self-hosted runner**, select Linux and ARM64 and obtain a temporary registration token. Use your own GitHub organization in the registration command.

Inside the guest, enter the token without recording it literally in shell history, then register the runner:

```bash
cd ~/actions-runner
GITHUB_ORG="your-organization"
read -r -s -p 'Registration token: ' RUNNER_REGISTRATION_TOKEN
printf '\n'

./config.sh \
  --url "https://github.com/${GITHUB_ORG}" \
  --token "$RUNNER_REGISTRATION_TOKEN" \
  --name tart-linux-test-001 \
  --labels example-ci \
  --ephemeral \
  --unattended

unset RUNNER_REGISTRATION_TOKEN
./run.sh
```

This example uses Bash in the Ubuntu guest. The token is still passed to the registration process, so the guest should be treated as sensitive during bootstrap and command arguments must be redacted from manager logs.

The runner should appear in GitHub with `self-hosted`, `Linux`, `ARM64`, and the example label `example-ci`. Trigger a small workflow in an authorized organization repository:

```yaml
name: Test Tart Runner

on:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  test:
    runs-on: [self-hosted, Linux, ARM64, example-ci]
    timeout-minutes: 10
    steps:
      - name: Verify guest environment
        run: |
          echo "Runner: $RUNNER_NAME"
          echo "OS: $RUNNER_OS"
          uname -a
          whoami
      - name: Complete the test
        run: echo "Ephemeral Tart runner works!"
```

The expected result is a successful job followed by the runner process exiting and its registration disappearing. [GitHub's ephemeral runner option](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#ephemeral-runners-for-autoscaling) limits that registration to a single job.

The VM itself is still there. Once the job has finished, return to the Mac and remove the disposable guest:

```bash
tart stop runner-test-001
tart delete runner-test-001
```

The Ubuntu test proved the single-job registration and manual cleanup path. The warm runner I use today follows the same lifecycle with the macOS image and automated cleanup.

## 3. Make the Workflow Declare Its Dependencies

A fresh VM quickly reveals hidden dependencies. If `dotnet build` worked only because I installed an SDK interactively on the old host, the workflow needs to say which SDK it expects.

In the Ubuntu prototype, a .NET build could install its SDK explicitly with [`actions/setup-dotnet`](https://github.com/actions/setup-dotnet). The `runs-on` labels in this example target that experimental Linux runner.

```yaml
name: Build .NET

on:
  workflow_dispatch:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: [self-hosted, Linux, ARM64, example-ci]
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - name: Install .NET SDK
        uses: actions/setup-dotnet@v5
        with:
          dotnet-version: '10.0.x'
      - run: dotnet restore
      - run: dotnet build --configuration Release --no-restore
      - run: dotnet test --configuration Release --no-build
```

The image must contain a runner version compatible with the actions being used. For a repository with `global.json`, I would use `setup-dotnet`'s `global-json-file` input so local development and CI read the same SDK selection. A floating patch version is convenient; an exact version gives tighter reproducibility.

Node projects should similarly select their Node version, install dependencies from the lockfile, and run their build. A MAUI job should declare its workload installation or restoration and target `macOS` instead of `Linux` when Apple tooling is required. Xcode selection and signing assets need explicit treatment too.

Caching can reduce repeated downloads, but a cache should be an optional acceleration. A missing cache must still result in a correct build. I also want caches separated by OS, architecture, and dependency inputs rather than sharing writable host directories across every guest.

## 4. Design the Webhook Mode

The manual process showed what the service needed to automate. The manager includes a separate queued mode, built with ASP.NET Core on .NET 10 and SQLite for durable job and VM records. The Mac mini uses warm mode today.

In queued mode, GitHub’s [`workflow_job` event](https://docs.github.com/en/webhooks/webhook-events-and-payloads#workflow_job) supplies lifecycle notifications. The design I worked toward was as follows.

1. Receive and validate the webhook, then durably record relevant job events.
2. Recognize this pool's labels and select the allowed Linux or macOS image.
3. Wait for available capacity, then record a unique VM name and clone the image.
4. Boot the guest and wait for SSH readiness with a timeout.
5. Obtain a fresh registration token and register a uniquely named ephemeral runner.
6. Track which job that runner actually accepts.
7. Collect diagnostics, remove the VM, and reconcile any leftover registration.

The label mapping is deliberately small:

| Required labels | Local image | Intended work |
| --- | --- | --- |
| `self-hosted`, `Linux`, `ARM64`, `example-ci` | `example-ubuntu-ci` | General .NET, web, and automation jobs |
| `self-hosted`, `macOS`, `ARM64`, `example-ci` | `example-macos-ci` | Xcode and Apple platform builds |

Labels are routing inputs. Repository access and runner groups still need to restrict who can use this infrastructure. Unknown label combinations should never turn into arbitrary image names or host commands.

The webhook handler should [validate `X-Hub-Signature-256`](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) against the raw request body before accepting work. It should acknowledge promptly after durable recording, leaving VM startup to a background worker.

The planned SQLite records make that worker recoverable: delivery identity, job identity and attempt, requested labels, image, VM name, runner ID, state, timestamps, and failure details. Duplicate deliveries must not create duplicate capacity. Cancellations and reordered events must not resurrect completed work.

### Registration Tokens Are Created When Needed

The guest images do not contain registration tokens or organization API credentials. The manager authenticates to GitHub from the host and calls the [organization registration-token endpoint](https://docs.github.com/en/rest/actions/self-hosted-runners#create-a-registration-token-for-an-organization) after the guest becomes reachable.

That registration token expires after one hour. The expiry controls when it can be used to register; it does not impose a one-hour job limit after successful registration. If bootstrap fails long enough for the token to expire, the manager needs a new token.

The manager uses a GitHub App installation token to request registration tokens. The app’s private key stays on the host, and the guest receives the temporary token it needs to register.

### Cleanup Is Part of the Job

Normal completion is only one path. A VM may fail to boot, SSH may never appear, registration may fail, or the host may restart halfway through a build. The service needs bounded startup and job lifetimes, cleanup that can be retried, and reconciliation between SQLite, Tart, and GitHub on startup.

I want diagnostics retained outside the disposable guest before deletion, with limits on retention and disk usage. A cleanup failure should remain visible and keep consuming its reserved capacity until reconciled. Otherwise a supposedly small pool can accumulate orphaned VMs.

Those are validation requirements for the manager, not claims that every recovery path has already been exercised.

## Resource Limits and Isolation Still Matter

Memory sets the one-VM limit on this Mac, and the host also needs disk headroom for the base image and writable clones. A separate Linux pool would share those same resources. The hosted fallback lets builds continue during clone replacement or when the Mac is offline.

Both prototype images are ARM64, as is the current macOS guest. Dependencies and third-party actions need to support that architecture. Docker-based actions and service containers also have their own requirements: [GitHub requires a Linux runner with Docker installed](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#requirements-for-self-hosted-runner-machines). Tart alone does not provide that runtime; I would test Docker support inside the guest before routing jobs that depend on it.

VMs improve separation from the host, but shared folders, network access, SSH credentials, and signing secrets can cross that boundary. My default is no writable host home-directory mounts and no host management credentials in job environments. I still need to control which repositories and workflow changes may execute here.

## Where This Leaves the Fleet

The original LaunchDaemon fleet was a practical way to get builds running. The Mac mini still handles a useful share of CI, and each local job now gets a clean guest. On this machine, one runner is enough to make use of the hardware I already have. When work overlaps, GitHub-hosted runners give it somewhere to go.
