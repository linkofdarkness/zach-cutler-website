using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace GitHubActionsTartManager;

internal sealed class GitHubRunnerClient(HttpClient client, IOptions<RunnerOptions> options)
{
    private string? _installationToken;
    private DateTimeOffset _installationTokenExpiresAt;
    private string RunnersPath => $"orgs/{options.Value.Organization}/actions/runners";

    public async Task<string> CreateRegistrationToken(CancellationToken cancellationToken)
    {
        using HttpRequestMessage request = await CreateRequest(HttpMethod.Post, $"{RunnersPath}/registration-token", cancellationToken);
        using HttpResponseMessage response = await client.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        using JsonDocument payload = await ReadJson(response, cancellationToken);
        return ReadToken(payload);
    }

    public async Task RemoveRegistration(string name, CancellationToken cancellationToken)
    {
        using HttpRequestMessage list = await CreateRequest(
            HttpMethod.Get, $"{RunnersPath}?name={Uri.EscapeDataString(name)}", cancellationToken);
        using HttpResponseMessage response = await client.SendAsync(list, cancellationToken);
        response.EnsureSuccessStatusCode();

        using JsonDocument payload = await ReadJson(response, cancellationToken);
        foreach (JsonElement runner in payload.RootElement.GetProperty("runners").EnumerateArray())
        {
            if (!string.Equals(runner.GetProperty("name").GetString(), name, StringComparison.Ordinal))
            {
                continue;
            }

            long id = runner.GetProperty("id").GetInt64();
            using HttpRequestMessage delete = await CreateRequest(HttpMethod.Delete, $"{RunnersPath}/{id}", cancellationToken);
            using HttpResponseMessage deleted = await client.SendAsync(delete, cancellationToken);
            if (deleted.StatusCode != System.Net.HttpStatusCode.NotFound)
            {
                deleted.EnsureSuccessStatusCode();
            }

            return;
        }
    }

    private async Task<HttpRequestMessage> CreateRequest(HttpMethod method, string path, CancellationToken cancellationToken)
    {
        string token = await GetInstallationToken(cancellationToken);
        return new(method, path) { Headers = { Authorization = new("Bearer", token) } };
    }

    private async Task<string> GetInstallationToken(CancellationToken cancellationToken)
    {
        if (_installationToken is not null && DateTimeOffset.UtcNow < _installationTokenExpiresAt.AddMinutes(-5))
        {
            return _installationToken;
        }

        RunnerOptions configuration = options.Value;
        string jwt = CreateAppJwt(configuration.AppId, configuration.AppKeyPath);
        using HttpRequestMessage request = new(HttpMethod.Post, $"app/installations/{configuration.InstallationId}/access_tokens")
        {
            Headers = { Authorization = new("Bearer", jwt) },
            Content = JsonContent.Create(new { permissions = new { organization_self_hosted_runners = "write" } })
        };
        using HttpResponseMessage response = await client.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        using JsonDocument payload = await ReadJson(response, cancellationToken);
        _installationTokenExpiresAt = payload.RootElement.GetProperty("expires_at").GetDateTimeOffset();
        _installationToken = ReadToken(payload);
        return _installationToken;
    }

    private static string CreateAppJwt(long appId, string keyPath)
    {
        using RSA rsa = RSA.Create();
        rsa.ImportFromPem(File.ReadAllText(keyPath));

        long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        string header = Base64Url(JsonSerializer.SerializeToUtf8Bytes(new { alg = "RS256", typ = "JWT" }));
        string payload = Base64Url(JsonSerializer.SerializeToUtf8Bytes(new
        {
            iat = now - 60,
            exp = now + 540,
            iss = appId.ToString(CultureInfo.InvariantCulture)
        }));
        string unsigned = $"{header}.{payload}";
        byte[] signature = rsa.SignData(Encoding.ASCII.GetBytes(unsigned), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return $"{unsigned}.{Base64Url(signature)}";
    }

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static string ReadToken(JsonDocument payload) =>
        payload.RootElement.GetProperty("token").GetString() ?? throw new InvalidOperationException("GitHub returned no token.");

    private static async Task<JsonDocument> ReadJson(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        await using Stream content = await response.Content.ReadAsStreamAsync(cancellationToken);
        return await JsonDocument.ParseAsync(content, cancellationToken: cancellationToken);
    }
}
