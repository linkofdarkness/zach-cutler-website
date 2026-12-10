---
slug: 2026-ephemeral-github-actions-runners-with-tart
title: "Running One Disposable GitHub Actions Runner on an 8 GB Mac mini"
date: 2026-11-07
last_update:
  date: 2026-12-09
  author: Zach Cutler
authors:
  - name: Zach Cutler
tags: [github, github-actions, macos, ubuntu, dotnet, automation, devops]
description: "Set up a reusable macOS Tart image, run one disposable GitHub Actions runner on an 8 GB Mac mini, and route overflow to GitHub-hosted runners."
keywords: [GitHub Actions, ephemeral runners, Tart, Mac mini, Linux, macOS, ARM64, .NET, CI]
---

![Tart for Apple Silicon](./tart.webp)

## Why Use Disposable Runners?

My original Mac mini setup ran several persistent GitHub Actions runners directly on macOS. That gave me parallel builds, but jobs could inherit workspaces, SDKs, caches, and other changes left by earlier jobs. For that setup, see [Running a Small GitHub Actions Runner Fleet on macOS](/blog/2026-macos-github-actions-runner-fleet).

A disposable runner gives each job a fresh copy of the same macOS image. Keep shared platform tooling like Xcode in the image, declare project dependencies in each workflow, and delete the VM when the job ends. On my 8 GB Mac mini, I keep one guest ready and use GitHub-hosted runners when the Mac is busy or offline.

<!-- truncate -->

## What You Need

- An Apple silicon Mac with enough memory for the host and guest, plus disk space for the base image, Xcode, and build output.
- Tart to build, clone, and run an ARM64 macOS VM. Install Xcode in the guest if your workflows build for Apple platforms. [Tart Quick Start](https://tart.run/quick-start/)
- The .NET 10 SDK on the host and a dedicated macOS account for the manager. The manager uses SSH to configure and start the runner inside each clone. [GitHub Actions Tart manager example](https://github.com/linkofdarkness/zach-cutler-website/tree/main/examples/github-actions-tart-manager)
- A GitHub organization, a GitHub App that can manage its self-hosted runners, and a runner group restricted to the repositories that should use the Mac.

## 1. Set Up Tart and Build the macOS Image

### 1.1 Install Tart on the Host

Install Tart and confirm that the account that will run the manager can execute it.

```bash
brew install openai/tools/tart
tart list
```

### 1.2 Build the Base Image

Clone a macOS image into a local VM called `example-macos-ci`, then boot it with a display for setup. Choose an image compatible with your host and the Xcode version your builds require. For repeatable image updates, record the exact source version you used. [Tart VM images](https://tart.run/quick-start/#vm-images)

```bash
tart clone ghcr.io/cirruslabs/macos-tahoe-base:latest example-macos-ci
tart run example-macos-ci
```

Inside the guest:

1. Set up the guest account, replace any default credentials, and enable Remote Login for the account. Add the manager account’s SSH **public** key.
2. Install Git and the GitHub Actions runner prerequisites. Download and extract the **macOS ARM64** runner into `~/actions-runner` while signed in as the guest account. Leave it unregistered so each clone starts without runner credentials or a previous job workspace. [GitHub runner setup](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners)
3. Install the Xcode version your workflows need and complete its first-launch setup. Keep repository-specific SDK versions, package restores, and signing configuration in the workflows.
4. Verify the guest’s SSH host public key from the VM console. Save it on the Mac in a dedicated known-hosts file with `tart-example-guest` as the host field. The manager uses this alias to verify the key when a clone gets a different IP address.
5. Shut down the guest. Use this powered-off VM as the source for all runner clones.

### 1.3 Verify SSH on a Clone

Start a disposable copy to verify that the manager account can reach a headless guest and find the runner files. Keep the VM process running while you check SSH from a second terminal.

```bash
tart clone example-macos-ci runner-test-001
tart run --no-graphics runner-test-001
```

Set the guest username and key paths to match your setup. From the account that will run the manager, run:

```bash
GUEST_USER="your-guest-user"
SSH_KEY="$HOME/.ssh/example-ci-key"
KNOWN_HOSTS="$HOME/.ssh/example-ci-known-hosts"

ssh -i "$SSH_KEY" \
  -o StrictHostKeyChecking=yes \
  -o "UserKnownHostsFile=$KNOWN_HOSTS" \
  -o HostKeyAlias=tart-example-guest \
  "${GUEST_USER}@$(tart ip runner-test-001)" \
  'test -x "$HOME/actions-runner/config.sh" && test -x "$HOME/actions-runner/run.sh"'
```

Once the check passes, remove the test clone.

```bash
tart stop runner-test-001
tart delete runner-test-001
```

## 2. Configure the Manager and Run a Job

### 2.1 Set Up GitHub Access

1. Create a runner group and grant access to the repositories whose workflows you trust. [Managing runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access)
2. Install a GitHub App in the organization with **Self-hosted runners** read and write permission. Store its private key on the host, outside the checkout. The manager uses the app to request a short-lived registration token once the guest is reachable. [Organization runner registration token](https://docs.github.com/en/rest/actions/self-hosted-runners#create-a-registration-token-for-an-organization)

### 2.2 Start the Manager

Set the organization, runner group, image name, guest username, SSH paths, and GitHub App settings from the example README. The example defaults to four guest CPUs, 5 GiB of RAM, and the runner label `example-tart`. Run it in the foreground with `dotnet run` from the example directory. Once it works, run it under the dedicated host account with `launchd` to keep the service available. [Manager configuration](https://github.com/linkofdarkness/zach-cutler-website/tree/main/examples/github-actions-tart-manager#configure-and-run)

The manager boots a clone, registers its runner with `--ephemeral`, and waits for GitHub to assign a job. GitHub deregisters the runner after the job. The manager deletes the clone and boots a replacement. This warm runner loop keeps a guest ready without an inbound webhook or public tunnel. [GitHub’s ephemeral runner lifecycle](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#ephemeral-runners-for-autoscaling)

### 2.3 Verify the Runner and Route Builds

1. Confirm the runner is online in GitHub, then run a small workflow in an allowed repository with `runs-on: [self-hosted, macOS, ARM64, example-tart]`. Substitute your label if you changed it. Check that the job succeeds, the original clone disappears, and a runner with a fresh name comes online.
2. Update your build workflows to select their SDKs, restore dependencies from lockfiles where available, and install required workloads. Keep dependency caches optional so a fresh guest can build on its first run.
3. Configure hosted fallback in the workflows. My selector uses the workflow’s `GITHUB_TOKEN` to dispatch a small probe targeting the Mac’s labels. The probe checks out no code and has no token permissions. A successful probe uses up its runner’s one job, so the build uses the next clone. If the probe times out after 90 seconds, the selector routes iOS builds to `macos-26` and Android and server builds to `ubuntu-latest`.

## Tradeoffs Compared With Persistent Runners

The [persistent LaunchDaemon fleet](/blog/2026-macos-github-actions-runner-fleet) shares the host’s macOS installation across several workers. Tart gives each job a clean workspace and a fresh copy of the same OS and tools. That makes it easier to reproduce failures caused by the environment and keeps ordinary build changes inside a VM. The persistent fleet uses fewer resources per worker and can reuse local dependencies between builds.

- **Disk space.** Tart’s Tahoe base image alone is a 25 GB download. Plan for the local image, Xcode and its platform components, and the writable data that accumulates in a clone during a build. The persistent fleet shares one host Xcode installation. [Tart Quick Start](https://tart.run/quick-start/)
- **Memory and CPU.** The macOS guest gets 5 GiB of RAM and four virtual CPUs in my setup. The host still needs memory and CPU for macOS and the manager, even while the guest is waiting for a job.
- **One local job at a time.** The persistent fleet can run several jobs concurrently. This Mac has room for one macOS VM, and the manager needs time to boot and register its replacement after each job. Hosted fallback handles overlapping builds and periods when the Mac is unavailable.
- **Maintenance and access.** A fresh image keeps the toolchain consistent across jobs. It also adds an image to patch and test, SSH keys to manage, and guest logs to collect before cleanup when you need them. Restrict runner access to trusted repositories and keep host management credentials and writable host mounts out of the VM.

I tested the same single-job lifecycle in an ARM64 Ubuntu Tart guest and considered Apple’s `container` tool for general Linux jobs. On this 8 GB Mac, I kept the one macOS guest because it can run both Xcode and Android builds. Linux jobs can use GitHub-hosted runners. Workflows that use Docker container actions or service containers need a Linux runner with Docker installed. [Apple’s `container` project](https://github.com/apple/container) · [GitHub runner requirements](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#requirements-for-self-hosted-runner-machines)
