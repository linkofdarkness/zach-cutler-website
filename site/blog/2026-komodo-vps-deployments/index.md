---
slug: 2026-komodo-vps-deployments
title: "Automating My VPS Deployments with Komodo and GitHub Container Registry"
date: 2026-12-22
authors:
  - name: Zach Cutler
tags: [github, github-actions, dotnet, aspnet, docker, compose, vps, automation, devops, komodo]
description: "How I use GitHub Actions to publish versioned .NET container images to GHCR and Komodo to automatically deploy Docker Compose stacks on my VPS every time a new image is available."
keywords: [Komodo, GitHub Actions, GHCR, GitHub Container Registry, ASP.NET Core, .NET, Docker Compose, VPS, CI/CD, release automation]
---

I've been running a number of my websites and APIs on a VPS using Docker Compose. Each application had a Dockerfile on the server that would consume a local checkout of its source code, restore NuGet packages, build the application, and create a container image. It was a pretty straightforward setup, and it worked well when I only had a handful of things to deploy.

Each application has its own GitHub repository. I also maintain a separate infrastructure repository containing the Docker Compose files and other server configuration, with a checkout on the VPS.

As the number of applications grew, I started spending more of my deployment time keeping those source checkouts up to date and waiting for builds to finish on a machine that was also serving production traffic. I wanted a way to deploy and monitor all those Compose stacks from one place, so I installed [Komodo](https://komo.do/) on the VPS. I already use GitHub Releases for versioning my applications, which made a release a natural point to build and publish a container image that Komodo could deploy.

I'm now using GitHub Actions to publish my .NET applications to [GitHub Container Registry (GHCR)](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). Komodo manages the deployment of those images using the Compose files in my infrastructure repository. I can now release a new version of an application independently of the configuration used to run it on my VPS.

One of my favorite parts of this setup is that I no longer need to log into the VPS or even open the Komodo interface to deploy an application. I can merge a pull request and publish a release on the go from the GitHub app or an agent harness. GitHub Actions builds and publishes the container images, and Komodo checks for updated images every five minutes and deploys them automatically. I can get an update into production without sitting down at my computer or opening a server terminal.

<!-- truncate -->

## The Deployment Model

Here's what the new flow looks like.

~~~mermaid
flowchart LR
  release["Publish GitHub release"]
  build["Build and test"]
  subgraph jobs["GitHub Actions publish jobs"]
    api["API image"]
    web["Web image"]
    admin["Admin image"]
  end
  registry["GitHub Container Registry"]
  infra["Infrastructure repository"]
  checkout["VPS infrastructure checkout"]
  core["Komodo Core"]
  periphery["Komodo Periphery"]
  vps["Docker Compose stacks"]
  release --> build
  build --> api
  build --> web
  build --> admin
  api --> registry
  web --> registry
  admin --> registry
  infra -->|Git pull| checkout
  checkout -->|Compose files| periphery
  core -->|Global Auto Update every 5 min| periphery
  periphery -->|Check image digests| registry
  periphery -->|Pull and recreate| vps
  registry -->|Release images| vps
~~~

A release tells GitHub Actions to check out the released source, verify that it builds and passes its tests, and publish the required container images. Komodo runs its Global Auto Update procedure every five minutes to check for newer images. When it detects an updated image digest, Periphery pulls the image and applies the Compose configuration automatically. Which configuration to use, where to persist data, and how nginx routes traffic are still concerns of the infrastructure repository.

For the image itself, I wanted three tags.

- **Release version** (`1.2.3`) lets me deploy a particular release.
- **Commit SHA** (`sha-<commit>`) allows me to identify the source revision used to build the image.
- **Latest** (`latest`) lets my Compose services track the most recently published container and gives Komodo a stable tag to monitor for automatic updates.

Those tags point to the same image when it's published. Docker tags can be reassigned, so a digest is the option to use if I need to pin the image immutably. I've also set my workflows to keep the five most recent package versions. That gives me a small rollback window without accumulating every image forever.

## Setting Up Komodo on the VPS

Komodo itself runs as a Docker Compose stack on my VPS. I added its Compose file and nginx configuration to the same infrastructure repository I already use to manage the server.

There are three services in that stack.

- **Core** provides the web interface and API where I configure stacks, initiate deployments, and monitor the results.
- **Periphery** runs alongside Core and carries out operations on the Docker host. It has access to the Docker socket and the infrastructure directories it needs to deploy my existing Compose files.
- **MongoDB** persists Komodo's configuration and state.

The Core service sits behind my existing nginx reverse proxy. Periphery's root directory is mounted at the same path on the host and inside its container, which is important because Compose resolves bind mounts on the Docker host. I use the existing infrastructure checkout under that directory so a deployment has access to the local configuration and data alongside its Compose file.

The [Komodo setup documentation](https://komo.do/docs/setup) explains how to install Core and connect a Periphery agent. From there, I can represent an existing Compose project as a [Stack](https://komo.do/docs/deploy/compose). Each Stack is associated with the Server that will run it and the Compose file for the project. Komodo can use Compose files already present on a host or clone them directly from Git. I already use a [GitHub App to pull configuration updates](../2026-github-apps-for-personal-automation/index.md) onto the VPS, so Komodo can use the existing checkout.

When importing a running Compose project, the project name and paths matter. Using the same Compose project name and files allows Komodo to manage the existing containers and their accompanying configuration. This was particularly helpful because I was migrating services that were already running on the machine.

I started by moving the Lod Softworks website from a local Docker build to a GHCR image deployed through Komodo. Then I applied the same pattern to my other first-party applications.

### Enabling Automatic Image Updates

After configuring the two environment files required for Komodo Core and Periphery, I configured automatic deployments entirely through the Komodo web interface. It took two changes.

#### Schedule Global Auto Update

I opened **Procedures > Global Auto Update**, an existing procedure in Komodo. Under **Schedule**, I enabled the schedule, selected the English format, and set its expression to **Every 5 minutes**.

![Komodo Global Auto Update procedure with its English schedule set to Every 5 minutes](./komodo-global-auto-update-schedule.png)

#### Enable Auto Update for a Stack

Next, I opened **Stacks**, selected the relevant application stack, and navigated to its **Auto Update** settings. I enabled the **Auto Update** toggle. I repeated this for the other application stacks I wanted to manage this way.

![Komodo Stack settings showing Poll for Updates and Auto Update enabled, with Full Stack Auto Update disabled](./komodo-stack-auto-update.png)

The scheduled procedure checks the images used by my stacks every five minutes. When it finds a newer image in GHCR for a service with Auto Update enabled on its Stack, Komodo pulls the image and redeploys the service automatically. I leave Full Stack Auto Update disabled so Komodo can update the affected services individually.

These two settings are what make automated releases possible. I can publish a release in GitHub and let Komodo take care of deploying the updated images on its next scheduled run.

## Building Containers with the .NET SDK

Most of the applications I host are ASP.NET Core applications. The Dockerfiles I had been maintaining were all variations of the same multi-stage build, so I opted to use the [container publishing support in the .NET SDK](https://learn.microsoft.com/en-us/dotnet/core/docker/publish-as-container).

With a .NET web project, I can publish an image directly to GHCR using a command similar to this one.

~~~bash
export ContainerImageTags="1.2.3;sha-$(git rev-parse HEAD);latest"

dotnet publish src/MyApp.Web/MyApp.Web.csproj   -c Release --os linux --arch x64   -t:PublishContainer   -p:ContainerRegistry=ghcr.io   -p:ContainerRepository=my-org/my-app-web
~~~

The SDK handles the application publish and creation of the image using an appropriate .NET base image. I can specify an architecture, base image, runtime user, or other settings as needed through MSBuild properties. For my simple web and API applications, this covers most of the work my Dockerfiles had been doing.

## Publishing on a GitHub Release

I have repositories that need to publish multiple container images. For instance, one application has a web frontend, a separate API, and an admin site. I wanted to build and test their common solution once and publish the containers in parallel.

To do this, I've created a composite action in each repository that publishes an individual project and cleans up its old images. Then I have a workflow that calls the action for each project using a matrix.

### Workflow

Below is a simplified example of `.github/workflows/publish-ghcr.yml`. Change the example project paths and package names to match your repository. If your solution includes mobile applications or platform-specific projects, you may need to build and test the relevant projects individually on the Linux runner.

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

I pass the commit checked out in the build job to each publish job. That keeps every image tied to the same tested revision, even when the publish jobs land on different runners.

The workflow is triggered when the release is published, including releases previously saved as drafts. The release tag is what gets added to the container image. The run name also includes the release's target commitish, which is usually the branch chosen at release creation but can be a commit SHA.

### Composite Action

Here's the action at `.github/actions/publish-ghcr/action.yml`.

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

The workflow supplies a package name, project path, and release tag, while the action handles the rest. The image version uses an underscore in place of the plus sign in SemVer build metadata, since Docker image tags don't allow the plus character.

The repository's `GITHUB_TOKEN` can authenticate the push to GHCR with the permissions declared in the workflow, including cleanup when the repository has administrative access to the package. For existing packages, make sure you've connected the package to the repository and granted the repository the appropriate Actions access.

### When Another Workflow Creates the Release

Some of my mobile applications already have an automation workflow that creates a GitHub release and publishes to various app stores. There's a wrinkle here. If a workflow creates a release using its own `GITHUB_TOKEN`, GitHub won't start another workflow in response to that release event. This is designed to avoid recursively triggering workflows.

In those repositories, my container publishing workflow is reusable. It accepts a release tag through `workflow_call`, checks out that tag, and is invoked directly by the existing release automation when it creates a new release. It retains the normal `release: published` trigger for releases I publish through GitHub myself.

See [GitHub's documentation on triggering workflows from workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) for more information about that behavior.

## Configuring Compose Stacks in Komodo

The actual change to my Compose files was pretty small. Where I had a build context referencing a checkout, I now have an image reference. A service might look something like this.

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
    networks:
      edge:
        aliases:
          - my-app-api

networks:
  edge:
    external: true
~~~

I've also standardized how I manage environment variables. Nonsecret settings live in a tracked `vars.env`, while credentials are kept on the VPS in a gitignored `secrets.env`. Compose loads the variables first, then the secrets. Each application has its own pair of files, and Komodo Core and Periphery have separate directories and pairs. The paths for configuration, certificates, and persistent application data match what each application needs.

There is a distinction between a service's `env_file` and the environment Compose uses to interpret the Compose file itself. For stacks that use variable substitution in their image references, volume paths, or other Compose settings, I also pass the appropriate files with `--env-file`. This mattered when I redeployed Komodo, which uses environment variables in its backup mount and MongoDB connection configuration. [Docker's documentation on variable interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/) covers this behavior.

An important thing to account for when moving away from a Dockerfile is anything that was previously copied into its runtime image. I had a service that expected an Azure Key Vault certificate at `/app/keyvault.pem`. I initially missed its volume mount when switching over to GHCR. The resulting image passed the build and test jobs, but the API crashed on the VPS because its Azure credential could no longer find the certificate. Adding the read-only bind mount restored that file where the application expected it.

The runtime user is also worth checking. The .NET container tools can default to a non-root user. Existing Dockerfiles might have run as a different user, and your mounted files need to be accessible by whichever user runs the container. This includes any directories the application writes to.

### Automatically Deploying a Release

For private images, the VPS needs authorization to pull from GHCR. I use the registry credentials on the host and grant them access to the relevant packages. GitHub documents authenticating with a [personal access token (classic) scoped to read packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry#authenticating-with-a-personal-access-token-classic). Komodo also supports [registry accounts](https://komo.do/docs/configuration/providers) for its deployments.

Once automatic updates are configured, my normal deployment process is straightforward.

1. Merge the changes to the application repository and publish a GitHub release.
2. GitHub Actions builds and tests the application, then publishes the new container images with their release, commit, and latest tags.
3. Komodo detects the new image digests during its next scheduled Global Auto Update run.
4. Periphery pulls the new images and recreates the relevant Compose services automatically.

The time to deployment includes the GitHub Actions run, the wait until Komodo's next poll, and the time needed to pull and start the containers. My application data remains in the mounted host directories.

Because the images in a multi-service application are published separately, Komodo may pick up one updated image before another is ready. I need to account for that when introducing changes that require coordinated updates across services.

I can still open a Stack in Komodo to deploy it manually if I need an immediate update, apply an infrastructure configuration change, or troubleshoot a failure. The same interface lets me see the deployment history, service status, health checks, and logs.

If I need to roll back to a previous application release, I can pin the desired version tag in Compose before redeploying the Stack. That keeps the automatic updater tracking the selected tag instead of the latest release. The version must still be available and compatible with the current data and configuration. When I'm ready to resume automatic release deployments, I can switch the image reference back to the latest tag.

Routine releases now make their way to the VPS without me having to open Komodo or a server terminal.

### What I Learned Running Komodo

During this migration, I also moved Komodo's persistent communication and encryption keys to a data directory, alongside the service's other configuration on disk. That let me recreate the containers while preserving the existing Komodo instance. I also learned that Periphery's `PERIPHERY_CONNECT_AS` setting must match the existing server name in Komodo. I had renamed mine through the UI, and its new configuration was still trying to connect under the original name.

## Where I'm At Now

I rolled this change out across eight repositories and their twelve containerized application services. The first batch of release workflows quickly highlighted a couple of things I needed to clean up. In addition to the missing Key Vault mount, one repository still had an old release workflow that tried to build a Node.js site and deploy it over FTP, even though it had since become an ASP.NET Core application. The new GHCR workflow successfully published its images, and the old workflow was no longer useful.

Another repository failed its locked NuGet restore because a security advisory had been published against one of its pinned packages. Catching that problem in the release pipeline gave me the opportunity to patch the dependency and test the fix before trying another deployment.

With those issues resolved, I redeployed all eight stacks through Komodo. At the end of the rollout, all 22 current containers were running without restarts, all twelve application containers were using their GHCR images, and every configured Docker health check was passing.

I like how this has simplified application updates. GitHub Actions now handles the build, tests, and container publishing for an application release. Komodo checks GHCR for updated images every five minutes and automatically deploys them to my VPS. Publishing a GitHub release is now all I need to do for a routine application deployment. I still have the Komodo interface available when I need to inspect a service or manually manage a stack.

### What's Next

The next thing I want to tackle is a backup and recovery strategy for Komodo and for the VPS as a whole. The application images can be recreated from GitHub. Databases, mounted application data, host configuration, credentials, and certificates still need a reliable recovery plan. Komodo itself also needs a separate backup of its encryption and identity keys alongside its [database backups](https://komo.do/docs/setup/backup).

I still need to decide what to back up, where to store the backups, how long to retain them, and how to test recovery. I'd like to be able to restore the entire VPS confidently if something happens to it.
