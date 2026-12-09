using System.Diagnostics;

namespace GitHubActionsTartManager;

internal static class ProcessRunner
{
    public static ProcessStartInfo StartInfo(string executable, IEnumerable<string> arguments)
    {
        ProcessStartInfo start = new(executable) { UseShellExecute = false };
        foreach (string argument in arguments)
        {
            start.ArgumentList.Add(argument);
        }

        return start;
    }

    public static async Task<ProcessResult> Run(
        string executable, IEnumerable<string> arguments, CancellationToken cancellationToken,
        string? input = null, Action<string>? onOutput = null)
    {
        cancellationToken.ThrowIfCancellationRequested();
        ProcessStartInfo start = StartInfo(executable, arguments);
        start.RedirectStandardInput = input is not null;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;

        using Process process = Process.Start(start) ?? throw new InvalidOperationException($"Could not start {executable}.");
        Task<string> output = ReadOutput(process.StandardOutput, onOutput);
        Task discardError = process.StandardError.BaseStream.CopyToAsync(Stream.Null);
        try
        {
            if (input is not null)
            {
                await process.StandardInput.WriteAsync(input.AsMemory(), cancellationToken);
                process.StandardInput.Close();
            }

            await process.WaitForExitAsync(cancellationToken);
            return new(process.ExitCode, await output);
        }
        finally
        {
            await Stop(process);
            await Task.WhenAll(output, discardError);
        }
    }

    public static async Task Stop(Process process)
    {
        if (!process.HasExited)
        {
            try
            {
                process.Kill(entireProcessTree: true);
            }
            catch (InvalidOperationException) when (process.HasExited)
            {
                // The process exited between the check and the kill.
            }
        }

        await process.WaitForExitAsync();
    }

    private static async Task<string> ReadOutput(StreamReader reader, Action<string>? onOutput)
    {
        if (onOutput is null)
        {
            return await reader.ReadToEndAsync();
        }

        while (await reader.ReadLineAsync() is string line)
        {
            onOutput(line);
        }

        return "";
    }
}

internal sealed record class ProcessResult(int ExitCode, string Output)
{
    public void EnsureSuccess(string operation)
    {
        if (ExitCode != 0)
        {
            throw new InvalidOperationException($"{operation} exited with code {ExitCode}.");
        }
    }
}
