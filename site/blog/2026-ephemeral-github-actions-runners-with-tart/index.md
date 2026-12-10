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
- The .NET 10 SDK on the host and a dedicated macOS account for the manager. The manager uses SSH to configure and start the runner inside each clone. [GitHub Actions Tart manager example](https://github.com/linkofdarkness/zach-cutler-website/tree/3c3892d2e23e38dcb0bf6b5bc8befa958dbd980f/examples/github-actions-tart-manager)
- A GitHub organization, a GitHub App that can manage its self-hosted runners, and a runner group restricted to the repositories that should use the Mac.

## Set Up Tart and Build the macOS Image

### Install Tart on the Host

Install Tart and confirm that the account that will run the manager can execute it.

```bash
brew install openai/tools/tart
tart list
```

### Build the Base Image

Clone a macOS image into a local VM called `example-macos-ci`, then boot it with a display for setup. Choose an image compatible with your host and the Xcode version your builds require. For repeatable image updates, record the exact source version you used. [Tart VM images](https://tart.run/quick-start/#vm-images)

```bash
tart clone ghcr.io/cirruslabs/macos-tahoe-base:latest example-macos-ci
tart run example-macos-ci
```

Prepare the base image inside the guest.

- Set up the guest account, replace any default credentials, and enable Remote Login for the account. Add the manager account’s SSH **public** key.
- Install Git and the GitHub Actions runner prerequisites. Download and extract the **macOS ARM64** runner into `~/actions-runner` while signed in as the guest account. Leave it unregistered so each clone starts without runner credentials or a previous job workspace. [GitHub runner setup](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners)
- Install the Xcode version your workflows need and complete its first-launch setup. Keep repository-specific SDK versions, package restores, and signing configuration in the workflows.
- Verify the guest’s SSH host public key from the VM console. Save it on the Mac in a dedicated known-hosts file with `tart-example-guest` as the host field. The manager uses this alias to verify the key when a clone gets a different IP address.
- Shut down the guest. Use this powered-off VM as the source for all runner clones.

### Test SSH and Register a Runner on a Clone

Start a disposable copy and keep it running while you connect over SSH from a second terminal.

```bash
tart clone example-macos-ci runner-test-001
tart run --no-graphics runner-test-001
```

Set the guest username and key paths to match your setup, then connect from the account that will run the manager.

```bash
GUEST_USER="your-guest-user"
SSH_KEY="$HOME/.ssh/example-ci-key"
KNOWN_HOSTS="$HOME/.ssh/example-ci-known-hosts"

ssh -i "$SSH_KEY" \
  -o BatchMode=yes \
  -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes \
  -o "UserKnownHostsFile=$KNOWN_HOSTS" \
  -o HostKeyAlias=tart-example-guest \
  "${GUEST_USER}@$(tart ip runner-test-001)"
```

In a private test repository, open **Settings → Actions → Runners → New self-hosted runner**. Select **macOS** and **ARM64**, then copy the repository URL and temporary registration token from GitHub’s configuration command. The runner files are already in the clone. [Adding a repository runner](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners#adding-a-self-hosted-runner-to-a-repository)

From the SSH session, start Bash and run the setup below. Replace the example repository URL and enter the token at the prompt.

```bash
bash
cd ~/actions-runner
read -r -s -p 'Registration token: ' RUNNER_TOKEN
printf '\n'

./config.sh \
  --url https://github.com/YOUR-ORG/YOUR-TEST-REPO \
  --token "$RUNNER_TOKEN" \
  --name runner-test-001 \
  --labels tart-manual-test \
  --ephemeral \
  --unattended

unset RUNNER_TOKEN
./run.sh
```

Wait for `Listening for Jobs`, then refresh the repository’s **Actions → Runners** settings and confirm that `runner-test-001` appears as **Idle**. To check the one-job lifecycle too, run a workflow in that repository with `runs-on: [self-hosted, macOS, ARM64, tart-manual-test]`. GitHub removes the registration once the job finishes. If you stop after the online check, press Ctrl+C in the guest and follow the runner’s **Remove** instructions in GitHub while you still have the clone. [Removing a repository runner](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/remove-runners#removing-a-runner-from-a-repository)

Back on the Mac, stop and delete the test clone.

```bash
tart stop runner-test-001
tart delete runner-test-001
```

## Automate the Runner With a Custom Manager

The manual test gives us the steps to automate on the Mac. My manager is a .NET background service that keeps one macOS runner ready, waits for it to finish a job, then replaces it with a clean clone. GitHub assigns jobs to the runner by group and label. The service starts the next VM as part of the same loop, so it can run without an inbound webhook or public tunnel.

### Set Up GitHub Access

- Create an organization runner group and grant access to the repositories whose workflows should run on the Mac. [Managing runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access)
- Install a GitHub App in the organization with **Self-hosted runners** read and write permission. Store the app’s private key on the host, outside the checkout. The manager exchanges its app credentials for an installation access token, then uses that access token to request a short-lived organization runner registration token. [Organization runner registration token](https://docs.github.com/en/rest/actions/self-hosted-runners#create-a-registration-token-for-an-organization)

### Follow the Runner Lifecycle in Code

- **Clone and boot.** The manager generates a unique name for the VM and runner, clones the base image, and sets the CPU and memory limits before booting headlessly. It polls `tart ip` and checks SSH against the pinned host key. It allows up to five minutes for provisioning and registration. [`TartRunner.cs`](https://github.com/linkofdarkness/zach-cutler-website/blob/3c3892d2e23e38dcb0bf6b5bc8befa958dbd980f/examples/github-actions-tart-manager/TartRunner.cs)
- **Register and wait.** Once SSH is ready, the manager requests a registration token and sends it over SSH to `config.sh` with `--ephemeral`, the runner group, and the label. The GitHub App private key stays on the host. The manager then runs `run.sh` over SSH and waits for it to exit. [`GitHubRunnerClient.cs`](https://github.com/linkofdarkness/zach-cutler-website/blob/3c3892d2e23e38dcb0bf6b5bc8befa958dbd980f/examples/github-actions-tart-manager/GitHubRunnerClient.cs) · [GitHub’s ephemeral runner lifecycle](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#ephemeral-runners-for-autoscaling)
- **Clean up and repeat.** GitHub removes the registration after one job. The manager stops and deletes the clone on exit, including when registration or the runner fails, and checks for a leftover GitHub registration. If it can’t delete the VM, it stops the loop so another clone won’t take its place. After an abrupt host shutdown, check for leftovers before restarting. [`TartRunner.cs`](https://github.com/linkofdarkness/zach-cutler-website/blob/3c3892d2e23e38dcb0bf6b5bc8befa958dbd980f/examples/github-actions-tart-manager/TartRunner.cs)

### Run the Example and Route Builds

Set the image name, SSH user and key paths, and GitHub organization, group, and app settings from the example README. The defaults give the guest four CPUs, 5 GiB of RAM, and the label `example-tart`. From the example directory, run `dotnet run` under the dedicated host account. Use `curl --fail http://127.0.0.1:5180/health` to check the manager’s reported runner state. Once the loop works, use `launchd` to keep the manager running. [Manager configuration](https://github.com/linkofdarkness/zach-cutler-website/tree/3c3892d2e23e38dcb0bf6b5bc8befa958dbd980f/examples/github-actions-tart-manager#configure-and-run)

- Confirm the runner is online in GitHub, then run a small workflow in an allowed repository with `runs-on: [self-hosted, macOS, ARM64, example-tart]`. Substitute your label if you changed it. Check that the job succeeds, the original clone disappears, and a runner with a fresh name comes online.
- Update your build workflows to select their SDKs, restore dependencies from lockfiles where available, and install required workloads. Keep dependency caches optional so a fresh guest can build on its first run.
- Configure hosted fallback in the workflows. My selector uses the workflow’s `GITHUB_TOKEN` to dispatch a small probe targeting the Mac’s labels. The probe checks out no code and has no token permissions. A successful probe uses up its runner’s one job, so the build uses the next clone. If the probe times out after 90 seconds, the selector routes iOS builds to `macos-26` and Android and server builds to `ubuntu-latest`.

## Tradeoffs Compared With Persistent Runners

The [persistent LaunchDaemon fleet](/blog/2026-macos-github-actions-runner-fleet) shares the host’s macOS installation across several workers. Tart gives each job a clean workspace and a fresh copy of the same OS and tools. That makes it easier to reproduce failures caused by the environment and keeps ordinary build changes inside a VM. The persistent fleet uses fewer resources per worker and can reuse local dependencies between builds.

- **Disk space.** Tart’s Tahoe base image alone is a 25 GB download. Plan for the local image, Xcode and its platform components, and the writable data that accumulates in a clone during a build. The persistent fleet shares one host Xcode installation. [Tart Quick Start](https://tart.run/quick-start/)
- **Memory and CPU.** The macOS guest gets 5 GiB of RAM and four virtual CPUs in my setup. The host still needs memory and CPU for macOS and the manager, even while the guest is waiting for a job.
- **One local job at a time.** The persistent fleet can run several jobs concurrently. This Mac has room for one macOS VM, and the manager needs time to boot and register its replacement after each job. Hosted fallback handles overlapping builds and periods when the Mac is unavailable.
- **Maintenance and access.** A fresh image keeps the toolchain consistent across jobs. It also adds an image to patch and test, SSH keys to manage, and guest logs to collect before cleanup when you need them. Restrict runner access to trusted repositories and keep host management credentials and writable host mounts out of the VM.

I tested the same single-job lifecycle in an ARM64 Ubuntu Tart guest and considered Apple’s `container` tool for general Linux jobs. On this 8 GB Mac, I kept the one macOS guest because it can run both Xcode and Android builds. Linux jobs can use GitHub-hosted runners. Workflows that use Docker container actions or service containers need a Linux runner with Docker installed. [Apple’s `container` project](https://github.com/apple/container) · [GitHub runner requirements](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#requirements-for-self-hosted-runner-machines)
