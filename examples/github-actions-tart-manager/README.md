# GitHub Actions Tart Manager

This .NET 10 example keeps one GitHub Actions runner ready in a disposable macOS Tart VM. It clones a prepared image, registers the runner for one job, deletes the VM after the runner exits, and creates a fresh clone. The workflows handle runner selection and hosted fallback. The example covers the warm runner from the post.

## Prepare the host and guest

- Install the .NET 10 SDK and put `tart` and `ssh` on the `PATH` of a dedicated macOS account on an Apple silicon Mac. [Tart quick start](https://tart.run/quick-start/)
- Prepare and shut down a macOS Tart image. Enable SSH for the guest account, add your SSH public key, and install an **unregistered** ARM64 GitHub Actions runner in `~/actions-runner` in the guest. Install Xcode if the workflows require it. [GitHub's runner setup instructions](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners)
- Record the prepared guest’s verified SSH host public key in a dedicated known-hosts file on the Mac. Use `tart-example-guest` as the host field so that the pin still works when clones receive different IP addresses. Keep the known-hosts file and private SSH key outside the checkout.
- Install a GitHub App on your organization with **Self-hosted runners: Read and write** organization permission. Save its private key outside the checkout. Create a runner group restricted to the repositories whose workflows you trust. [Managing runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access)

## Configure and run

Set these environment variables for the manager process. Use absolute paths for key files and the known-hosts file.

| Variable | Value |
| --- | --- |
| `RunnerManager__Organization` | Your GitHub organization slug |
| `RunnerManager__RunnerGroup` | The name of your restricted runner group |
| `RunnerManager__Image` | Your prepared Tart image name |
| `RunnerManager__GuestUser` | The SSH account in that image |
| `RunnerManager__SshKeyPath` | Path to the host’s private SSH key |
| `RunnerManager__KnownHostsPath` | Path to the pinned SSH host key file |
| `RunnerManager__AppId` | GitHub App ID |
| `RunnerManager__InstallationId` | GitHub App installation ID |
| `RunnerManager__AppKeyPath` | Path to the GitHub App private key file |
| `RunnerManager__Label` | Custom GitHub runner label, defaults to `example-tart` |
| `RunnerManager__Cpu` | Guest CPU count, defaults to `4` |
| `RunnerManager__MemoryMiB` | Guest memory in MiB, defaults to `5120` |

From this directory, run the manager in the foreground.

```sh
dotnet run
```

Check the local status from another terminal. Once the runner is online, a trusted test workflow targeting `[self-hosted, macOS, ARM64, example-tart]` can use it. Substitute your configured label if you changed it.

```sh
curl --fail http://127.0.0.1:5180/health
```

Press Ctrl+C to stop and clean up the active VM. After an abrupt host shutdown, check Tart and the organization’s runner list for a leftover VM or registration with the same generated `example-tart-` name before restarting. The sample handles one clone at a time and leaves crash recovery to the operator.
