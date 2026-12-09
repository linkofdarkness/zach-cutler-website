using System.Diagnostics;
using System.Globalization;
using System.Net;
using Microsoft.Extensions.Options;

namespace GitHubActionsTartManager;

internal sealed class TartRunner(
    IOptions<RunnerOptions> options, GitHubRunnerClient github, ILogger<TartRunner> logger) : BackgroundService
{
    private string _status = "starting";

    public string Status => Volatile.Read(ref _status);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunOnce(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (VmCleanupException)
            {
                throw;
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Runner failed. Retrying in 30 seconds.");
                await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
            }
        }
    }

    private async Task RunOnce(CancellationToken stoppingToken)
    {
        RunnerOptions configuration = options.Value;
        string vmName = $"example-tart-{Guid.NewGuid():N}";
        bool cloned = false;
        bool registrationAttempted = false;
        Process? vmProcess = null;

        try
        {
            SetStatus("provisioning");
            using CancellationTokenSource startup = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            startup.CancelAfter(TimeSpan.FromMinutes(5));

            await RunTart(["clone", configuration.Image, vmName], startup.Token);
            cloned = true;
            await RunTart([
                "set", vmName,
                "--cpu", configuration.Cpu.ToString(CultureInfo.InvariantCulture),
                "--memory", configuration.MemoryMiB.ToString(CultureInfo.InvariantCulture)
            ], startup.Token);

            vmProcess = Process.Start(ProcessRunner.StartInfo("tart", ["run", "--no-graphics", vmName]))
                ?? throw new InvalidOperationException("Could not start the Tart VM.");
            string[] ssh = await WaitForGuest(configuration, vmName, vmProcess, startup.Token);

            string token = await github.CreateRegistrationToken(startup.Token);
            registrationAttempted = true;
            string registrationScript = $"""
                set -eu
                cd "$HOME/actions-runner"
                ./config.sh --unattended --ephemeral --url {Quote("https://github.com/" + configuration.Organization)} --token {Quote(token)} --name {Quote(vmName)} --runnergroup {Quote(configuration.RunnerGroup)} --labels {Quote(configuration.Label)}
                """;
            ProcessResult registration = await ProcessRunner.Run("ssh", [.. ssh, "bash -s"],
                startup.Token, input: registrationScript + "\n");
            registration.EnsureSuccess("Runner registration");

            using CancellationTokenSource lifetime = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            lifetime.CancelAfter(TimeSpan.FromHours(12));
            ProcessResult run = await ProcessRunner.Run("ssh",
                [.. ssh, """cd "$HOME/actions-runner" && exec ./run.sh"""], lifetime.Token,
                onOutput: ObserveRunner);
            run.EnsureSuccess("Runner");
        }
        finally
        {
            SetStatus("cleaning");
            try
            {
                if (cloned)
                {
                    await DeleteVm(vmName, vmProcess);
                }
            }
            finally
            {
                vmProcess?.Dispose();
                if (registrationAttempted)
                {
                    await RemoveRegistration(vmName);
                }

                SetStatus("stopped");
            }
        }
    }

    private static async Task<string[]> WaitForGuest(
        RunnerOptions configuration, string vmName, Process vmProcess, CancellationToken cancellationToken)
    {
        while (!vmProcess.HasExited)
        {
            ProcessResult address = await ProcessRunner.Run("tart", ["ip", vmName], cancellationToken);
            if (address.ExitCode == 0 && IPAddress.TryParse(address.Output.Trim(), out IPAddress? ip))
            {
                string[] ssh = [
                    "-i", Path.GetFullPath(configuration.SshKeyPath),
                    "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
                    "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlias=tart-example-guest",
                    "-o", "GlobalKnownHostsFile=/dev/null", "-o", "UpdateHostKeys=no",
                    "-o", $"UserKnownHostsFile=\"{Path.GetFullPath(configuration.KnownHostsPath)}\"",
                    "-o", "ConnectTimeout=5", "-l", configuration.GuestUser, ip.ToString()
                ];

                ProcessResult probe = await ProcessRunner.Run("ssh", [.. ssh, "true"], cancellationToken);
                if (probe.ExitCode == 0)
                {
                    return ssh;
                }
            }

            await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken);
        }

        throw new InvalidOperationException("The Tart VM stopped before SSH became available.");
    }

    private static async Task RunTart(string[] arguments, CancellationToken cancellationToken)
    {
        ProcessResult result = await ProcessRunner.Run("tart", arguments, cancellationToken);
        result.EnsureSuccess($"Tart {arguments[0]}");
    }

    private static async Task DeleteVm(string vmName, Process? vmProcess)
    {
        using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(45));
        try
        {
            if (vmProcess is not null)
            {
                await ProcessRunner.Stop(vmProcess);
            }

            await ProcessRunner.Run("tart", ["stop", vmName], timeout.Token);
            await RunTart(["delete", vmName], timeout.Token);
        }
        catch (Exception exception)
        {
            throw new VmCleanupException(vmName, exception);
        }
    }

    private async Task RemoveRegistration(string vmName)
    {
        try
        {
            using CancellationTokenSource timeout = new(TimeSpan.FromSeconds(30));
            await github.RemoveRegistration(vmName, timeout.Token);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not remove the leftover GitHub runner registration for {Vm}.", vmName);
        }
    }

    private void ObserveRunner(string line)
    {
        if (line.Contains("Listening for Jobs", StringComparison.OrdinalIgnoreCase))
        {
            SetStatus("online");
        }
        else if (line.Contains("Running job:", StringComparison.OrdinalIgnoreCase))
        {
            SetStatus("busy");
        }
    }

    private void SetStatus(string status) => Volatile.Write(ref _status, status);

    private static string Quote(string value) => "'" + value.Replace("'", "'\"'\"'", StringComparison.Ordinal) + "'";

    private sealed class VmCleanupException(string vmName, Exception innerException)
        : Exception($"Could not delete Tart VM {vmName}. Check the VM before restarting the manager.", innerException);
}
