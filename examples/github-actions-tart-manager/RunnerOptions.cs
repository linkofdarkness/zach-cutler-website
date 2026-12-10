namespace GitHubActionsTartManager;

internal sealed record class RunnerOptions
{
    public string Organization { get; init; } = "";
    public string RunnerGroup { get; init; } = "";
    public string Label { get; init; } = "example-tart";
    public string Image { get; init; } = "";
    public int Cpu { get; init; } = 4;
    public int MemoryMiB { get; init; } = 5120;
    public string GuestUser { get; init; } = "";
    public string SshKeyPath { get; init; } = "";
    public string KnownHostsPath { get; init; } = "";
    public long AppId { get; init; }
    public long InstallationId { get; init; }
    public string AppKeyPath { get; init; } = "";
}
