using System.Text.RegularExpressions;
using GitHubActionsTartManager;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:5180");
builder.Logging.AddFilter("System.Net.Http.HttpClient", LogLevel.Warning);
builder.Services.Configure<HostOptions>(options => options.ShutdownTimeout = TimeSpan.FromSeconds(90));

builder.Services.AddOptions<RunnerOptions>()
    .BindConfiguration("RunnerManager")
    .Validate(options => Regex.IsMatch(options.Organization, @"\A[a-zA-Z0-9][a-zA-Z0-9-]*\z"),
        "Set RunnerManager:Organization to a GitHub organization name.")
    .Validate(options => !string.IsNullOrWhiteSpace(options.RunnerGroup)
        && !string.IsNullOrWhiteSpace(options.Label) && !options.Label.Contains(','),
        "Set RunnerManager:RunnerGroup and one RunnerManager:Label.")
    .Validate(options => !string.IsNullOrWhiteSpace(options.Image) && !options.Image.StartsWith('-')
        && options.Cpu > 0 && options.MemoryMiB > 0,
        "Set RunnerManager:Image to a prepared Tart image and use positive CPU and memory values.")
    .Validate(options => Regex.IsMatch(options.GuestUser, @"\A[a-zA-Z_][a-zA-Z0-9_-]*\z")
        && File.Exists(options.SshKeyPath) && File.Exists(options.KnownHostsPath),
        "Set RunnerManager:GuestUser, SshKeyPath, and KnownHostsPath.")
    .Validate(options => options.AppId > 0 && options.InstallationId > 0 && File.Exists(options.AppKeyPath),
        "Set RunnerManager:AppId, InstallationId, and AppKeyPath.")
    .ValidateOnStart();

builder.Services.AddHttpClient<GitHubRunnerClient>(client =>
{
    client.BaseAddress = new Uri("https://api.github.com/");
    client.Timeout = TimeSpan.FromSeconds(15);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("github-actions-tart-manager-example");
    client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
    client.DefaultRequestHeaders.Add("X-GitHub-Api-Version", "2026-03-10");
});

builder.Services.AddSingleton<TartRunner>();
builder.Services.AddHostedService(services => services.GetRequiredService<TartRunner>());

WebApplication app = builder.Build();
app.MapGet("/health", (TartRunner runner) => Results.Ok(new { runner = runner.Status }));
await app.RunAsync();
