---
slug: 2026-komodo-vps-deployments
title: "Automating My VPS Deployments with Komodo and GitHub Container Registry"
date: 2026-12-22
authors:
  - name: Zach Cutler
tags: [github, github-actions, dotnet, aspnet, docker, compose, vps, automation, devops, komodo]
description: "How I use GitHub Releases, GitHub Actions, GHCR, and Komodo to automatically deploy my Docker Compose applications to a VPS."
keywords: [Komodo, GitHub Actions, GHCR, GitHub Container Registry, ASP.NET Core, .NET, Docker Compose, VPS, CI/CD, release automation]
---

Until recently, deploying one of my websites or APIs meant logging into my VPS, pulling the latest source code, and rebuilding its Docker containers. It worked well enough when I only had a few applications running on the server. As I added more of them, I found myself repeating the same steps across multiple projects and waiting for builds to finish on the machine that was serving production traffic.

I wanted to be able to merge a pull request, publish a release in GitHub, and have the application update on its own. To accomplish this, I set up [Komodo](https://komo.do/) on my VPS and moved my application builds to GitHub Actions, which now publishes container images to [GitHub Container Registry (GHCR)](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).

:::note Self-hosted GitHub Actions runners

If you're interested in running GitHub Actions on your own hardware, I've written two articles about my Mac mini runner setup.

- [Running a Small GitHub Actions Runner Fleet on macOS](https://zachcutler.me/blog/2026-macos-github-actions-runner-fleet)
- [Running One Disposable GitHub Actions Runner on an 8 GB Mac mini](https://zachcutler.me/blog/2026-ephemeral-github-actions-runners-with-tart)

:::

One of the things I like most about this setup is that I can deploy an application on the go. I can merge and publish a release from the GitHub app on my phone or through an agent harness. After the release workflow finishes, Komodo picks up the new container images automatically. I don't even have to open Komodo, let alone SSH into the server.

<!-- truncate -->

## From a GitHub Release to Production

I already use GitHub Releases to version my applications, so I decided to use a published release as the trigger for my deployment pipeline.

~~~mermaid
flowchart TD
  release["Publish a GitHub release"]
  build["GitHub Actions builds and tests"]
  registry["Publish images to GHCR"]
  komodo["Komodo Global Auto Update<br/>Every 5 minutes"]
  running["Updated Docker Compose services on VPS"]
  release --> build --> registry
  komodo -->|Check image digests| registry
  registry -->|New image available| komodo
  komodo -->|Pull images and redeploy| running
~~~

The release workflow builds and tests the code associated with the release before publishing its container images. Every five minutes, Komodo checks for updates to the images used by my applications. If a new image is available, Komodo pulls it down and redeploys the affected services.

The Compose files and their configuration still live in a separate infrastructure repository I keep checked out on the VPS. Each application's source code and release workflow live in its own repository. This lets me update an application without having to change its Compose file for every release.

## Setting Up Komodo

Komodo is a lightweight, self-hosted application for managing Docker deployments, Compose stacks, servers, and automation. It gives me a centralized web interface where I can see which services are running on my VPS, view their logs, and manage their deployments.

Komodo itself runs on my VPS in Docker Compose with three services.

- **Core** hosts the web interface and API and manages the resources and scheduled procedures.
- **Periphery** is the agent that performs the Docker operations on the server.
- **MongoDB** stores Komodo's configuration and state.

For a small setup like mine, where Komodo pulls and deploys images already built by GitHub Actions, the overhead is typically modest. In published idle measurements of single-server Komodo installations, the three services together used roughly 200–300 MiB of RAM. MongoDB accounted for most of that memory at approximately 130–215 MiB. One Komodo 2.4 test also reported idle CPU usage of around 1% of a CPU core and 3.1 GB of disk space for the three container images. [Komodo 2.3 resource measurements](https://jacar.es/en/how-to-install-komodo-with-docker/), [Komodo 2.4 resource measurements](https://noderings.com/blog/komodo-docker-compose-vps).

Those figures give me a rough idea of the management overhead. The actual usage depends on the number of services Komodo manages and the amount of data stored in MongoDB. CPU and disk activity will also temporarily increase during image pulls and redeployments.

I run Core behind my existing nginx reverse proxy and give Periphery access to Docker and the directory containing my Compose projects. I followed the [Komodo setup documentation](https://komo.do/docs/setup) and configured the two environment files for Core and Periphery.

### Connecting Komodo to GitHub

I use two separate GitHub personal access tokens to give Komodo access to code repositories and the container registry. Both can be created from **Settings > Developer settings > Personal access tokens** in GitHub.

For repository access, I use a fine-grained token. This lets me select the repositories Komodo can access and grant read-only access to their contents. A Git account is useful if Komodo needs to clone a private repository, such as when a Stack references Compose files stored in GitHub. My existing Stacks use files on the VPS.

![GitHub fine-grained personal access tokens showing the Komodo code repositories token](./github-komodo-repository-token.png)

For pulling private images from GHCR, I use a classic token with only the `read:packages` scope. GitHub currently requires a classic personal access token for this type of registry authentication. The account also needs permission to read the packages Komodo will pull. [GitHub personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [GitHub Container Registry authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry#authenticating-with-a-personal-access-token-classic).

![GitHub classic personal access token for Komodo container registry with read:packages scope](./github-komodo-registry-token.png)

In Komodo, I have both accounts configured under **Settings > Providers**. To add them through the UI, use **New Account** in each of the corresponding sections and supply your GitHub username and token.

- **Git Accounts** uses `github.com` with the fine-grained repository token.
- **Registry Accounts** uses `ghcr.io` with the classic registry token.

![Komodo Providers settings showing github.com under Git Accounts and ghcr.io under Registry Accounts](./komodo-github-providers.png)

The registry account is the one Komodo uses for my automatic image updates. GitHub Actions publishes new images with its own workflow token, so Komodo only needs read access to the registry. [Komodo provider configuration](https://komo.do/docs/configuration/providers).

### Adding My Existing Compose Projects

In Komodo, a Docker Compose project is managed as a Stack. Since I already had several Compose projects running on my VPS, I could use those same files and associate each Stack with my server in Komodo. I made sure each Stack used the existing Compose project name so it would manage the containers belonging to that project.

For example, the Stack for this website uses **Files on Server**, with its run directory pointing to the existing Compose project and its file path set to the Compose file.

![Komodo Stack configuration for the Zach Cutler website showing the selected server, run directory, Compose file, and deployment controls](./komodo-stack-configuration.png)

I can deploy a Stack manually from the web interface, which is useful while setting it up and testing configuration changes. For everyday application releases, though, I wanted Komodo to handle deployments automatically.

## Configuring Automatic Deployments

I set up the automatic deployment behavior through Komodo's web interface using two settings.

### Schedule Global Auto Update

Komodo already has a procedure called **Global Auto Update**.

I opened **Procedures > Global Auto Update** and went to its **Schedule** settings. With the schedule enabled and the format set to **English**, I changed the expression to **Every 5 minutes**.

![Komodo Global Auto Update procedure with its English schedule set to Every 5 minutes](./komodo-global-auto-update-schedule.png)

This is the schedule Komodo uses to run its checks for available image updates.

### Enable Auto Update for Each Stack

Under **Stacks**, I selected the application stack I wanted to update automatically, opened its **Auto Update** settings, and enabled the **Auto Update** toggle.

![Komodo Stack settings showing Poll for Updates and Auto Update enabled, with Full Stack Auto Update disabled](./komodo-stack-auto-update.png)

With Auto Update enabled, Komodo redeploys a service when it discovers that a newer image exists for it. I leave **Full Stack Auto Update** disabled so only the services with updated images need to be redeployed.

I repeated this for the application stacks I wanted to automate. The five-minute schedule and the per-stack Auto Update setting take care of the deployment side of my workflow.

## Publishing Images to GitHub Container Registry

The other half of this setup is getting the application images into a registry that Komodo can pull from. Since my source code and release process are already on GitHub, [GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) was a natural fit.

I publish each image with three tags.

- **Release version**, such as `1.2.3`, so I can deploy a specific version of an application.
- **Commit SHA**, such as `sha-<commit>`, so I can trace an image back to the exact commit it was built from.
- **Latest**, which is the tag I reference in my Compose files. When I publish a new release, its new image digest is available under that same tag for Komodo to pick up.

All three tags reference the same image when it is first published. I also keep the five most recent package versions to give myself a small rollback window.

### Publishing .NET Images Without a Dockerfile

Most of my applications are built with ASP.NET Core, so I took advantage of the [.NET SDK's built-in container publishing support](https://learn.microsoft.com/en-us/dotnet/core/docker/publish-as-container). I can publish my web or API project directly to GHCR from a GitHub Actions runner with `dotnet publish`.

Here is the release workflow pattern I use for repositories that publish multiple projects, such as a website and its API. It runs the build and tests once and uses a matrix to publish each project's image from the same tested commit.

### GitHub Actions Workflow

The workflow belongs in `.github/workflows/publish-ghcr.yml`. The project paths and image names below are examples.

~~~yaml
name: Publish to GHCR
run-name: Publish ${{ github.event.release.tag_name }} from ${{ github.event.release.target_commitish }}

on:
  release:
    types: [published]

permissions:
  contents: read
  packages: write

jobs:
  build-and-test:
    runs-on: ubuntu-latest
    outputs:
      commit: ${{ steps.checkout.outputs.commit }}
    steps:
      - uses: actions/checkout@v4
        id: checkout
      - uses: actions/setup-dotnet@v4
        with:
          dotnet-version: '10.0.x'
      - run: |
          dotnet build -c Release
          dotnet test -c Release --no-build

  publish:
    needs: build-and-test
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        include:
          - project: src/MyApp.Web/MyApp.Web.csproj
            package-name: my-app-web
          - project: src/MyApp.Api/MyApp.Api.csproj
            package-name: my-app-api
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ needs.build-and-test.outputs.commit }}
      - uses: actions/setup-dotnet@v4
        with:
          dotnet-version: '10.0.x'
      - uses: ./.github/actions/publish-ghcr
        with:
          project: ${{ matrix.project }}
          package-name: ${{ matrix.package-name }}
          release-tag: ${{ github.event.release.tag_name }}
          token: ${{ secrets.GITHUB_TOKEN }}
~~~

The publishing job uses a composite action, which I keep in the application repository so I can share the same steps among the different projects.

### Composite Publishing Action

This is a simplified version of `.github/actions/publish-ghcr/action.yml`. It authenticates with GHCR using the workflow's GitHub token, publishes the image with the three tags, and removes package versions beyond the five I retain.

~~~yaml
name: Publish GHCR container
description: Publish a .NET container image and prune old package versions.

inputs:
  project:
    description: Path to the project
    required: true
  package-name:
    description: GHCR container package name
    required: true
  release-tag:
    description: GitHub release tag
    required: true
  token:
    description: GitHub token with package access
    required: true

runs:
  using: composite
  steps:
    - name: Authenticate with GHCR
      uses: docker/login-action@v3
      with:
        registry: ghcr.io
        username: ${{ github.actor }}
        password: ${{ inputs.token }}

    - name: Publish container
      shell: bash
      env:
        PROJECT_PATH: ${{ inputs.project }}
        CONTAINER_REPOSITORY: ${{ github.repository_owner }}/${{ inputs.package-name }}
        RELEASE_TAG: ${{ inputs.release-tag }}
      run: |
        image_tag=${RELEASE_TAG//+/_}
        export ContainerImageTags="latest;sha-$(git rev-parse HEAD);${image_tag}"

        dotnet publish "$PROJECT_PATH" \
          -c Release --os linux --arch x64 \
          -t:PublishContainer \
          -p:ContainerRegistry=ghcr.io \
          -p:ContainerRepository="${CONTAINER_REPOSITORY,,}"

    - name: Clean up old images
      uses: actions/delete-package-versions@v5
      with:
        package-name: ${{ inputs.package-name }}
        package-type: container
        min-versions-to-keep: 5
        token: ${{ inputs.token }}
~~~

The underscore substitution in the release tag allows me to use versions with SemVer build metadata, since Docker tags cannot contain a plus sign. The SDK also allows overrides such as the base image or runtime user if a particular application needs them.

For an existing GHCR package, the repository running the workflow needs the appropriate package access to publish and clean up old versions. The workflow grants its token `packages: write`.

### Releases Created by Other Workflows

Several of my mobile applications already have release workflows that publish to app stores. When another workflow creates a release with its own `GITHUB_TOKEN`, that event does not trigger my separate GHCR workflow. I make the publishing workflow reusable using `workflow_call` and invoke it directly from the mobile release workflow, passing the release tag along so the container images are built from the same version.

I also keep the regular `release: published` trigger for releases that I publish myself. [GitHub's documentation on triggering workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) explains this behavior.

## Using Registry Images in Docker Compose

My older Compose services used `build:` to build images on the VPS. To move a service to the new workflow, I replaced the build configuration with the corresponding image from GHCR.

For example, a service in my production Compose setup looks something like this.

~~~yaml
services:
  api:
    image: ghcr.io/my-org/my-app-api:latest
    restart: unless-stopped
    env_file:
      - ./api/vars.env
      - ./api/secrets.env
    volumes:
      - ./api/data/data-protection-keys:/data-protection-keys
      - ./api/appsettings.json:/app/appsettings.Production.json:ro
      - ./api/keyvault.pem:/app/keyvault.pem:ro
~~~

My production configuration, certificates and application data remain on the VPS and are mounted into the containers. I keep nonsecret environment settings in `vars.env` and credentials in a gitignored `secrets.env`.

With the GHCR registry account configured earlier, Komodo can pull the private images referenced in my Compose files.

Once a Stack is running with these image references, I can publish a new application release without updating its Compose file. The `latest` tag is what connects the registry to Komodo's automatic update procedure. The container keeps its existing configuration and mounted data when Komodo redeploys it.

## What I Learned During the Migration

I started with the Lod Softworks website and eventually rolled out the same publishing and deployment model across eight application repositories and twelve application containers.

One of my APIs relied on an Azure Key Vault certificate that its previous Dockerfile had copied into the image. The new registry image built successfully, but the API crashed on deployment because it could no longer find the certificate. I fixed that by mounting the existing certificate from the VPS at the path the application expected. I also had to account for the runtime user of the SDK-generated image and its access to mounted files.

The release workflows caught a few unrelated problems in the applications, too. One repository still had a release workflow that tried to deploy an old Node.js version of the site over FTP. Another had a locked NuGet dependency that failed restore because of a security advisory. Moving the build to the release workflow gave me a chance to resolve those problems before deployment.

For applications that publish multiple images, each image can become available at a different time. Komodo may update one service before the next image is published, so I need to keep that in mind when making changes that require multiple services to be upgraded together.

If I run into a problem with a release, I can open Komodo and inspect the deployment history, container status, health checks, or logs. I can also point Compose at a retained version tag and redeploy manually to roll back, assuming the old version is compatible with the current application data. Once the problem is resolved, I can switch it back to `latest` to resume automatic deployments.

## Where I'm At Now

By the end of the migration, all twelve application containers were running from images published to GHCR and all configured Docker health checks were passing. With the automatic updates configured, I only need to publish a release for routine application deployments. GitHub Actions takes care of compiling, testing, and publishing, and Komodo takes care of getting the new images running on the VPS. The wait for Komodo's next check is generally only a few minutes after the images become available.

The next thing I want to tackle is a proper backup and recovery strategy for the entire VPS. I can rebuild the images from my application repositories, but the databases, application data, host configuration, credentials, and Komodo's persistent configuration and encryption keys need their own recovery plan. Komodo provides [database backups](https://komo.do/docs/setup/backup), which will be part of that strategy.

For now, I get to spend a lot less time SSHing into my server and can get application updates out from wherever I happen to be.
