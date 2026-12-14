using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Storage;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.Localization;
using Microsoft.VisualStudio.Threading;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>
/// Runs <c>CodeWalkthroughHost.exe</c> with stdin and stdout as the protocol and stderr into the Output pane,
/// starting it again within a <see cref="RestartBudget"/> when it dies. Only the process started here is ever killed.
/// </summary>
internal sealed class HostProcess : IDisposable
{
    private static readonly Encoding Utf8 = new UTF8Encoding(false);
    private static readonly TimeSpan ShutdownGrace = TimeSpan.FromSeconds(2);

    private readonly HostProcessOptions options;
    private readonly RestartBudget restartBudget = new();
    private Process? process;
    private JsonLineConnection? connection;
    private bool isDisposed;

    public HostProcess(HostProcessOptions options)
    {
        this.options = options;
    }

    public async Task StartAsync()
    {
        var executable = InstallLayout.HostExecutable(InstallFolder.Path);
        if (!File.Exists(executable))
        {
            options.ReportProblem(Text.HostMissing(ProductText.DisplayName, executable));
            return;
        }

        var root = await options.ReadRootAsync();
        var started = Process.Start(new ProcessStartInfo(executable)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Utf8,
            StandardErrorEncoding = Utf8,
            WorkingDirectory = root ?? Path.GetDirectoryName(executable)
        }) ?? throw new InvalidOperationException($"Could not start {executable}");
        started.ErrorDataReceived += (_, line) =>
        {
            if (line.Data is not null)
            {
                options.Log.Write(line.Data);
            }
        };
        started.BeginErrorReadLine();

        var writer = new StreamWriter(started.StandardInput.BaseStream, Utf8);
        var hostConnection = new JsonLineConnection(started.StandardOutput, writer, options.Handler, options.Log.Write);
        process = started;
        connection = hostConnection;
        options.Log.Write($"Started the host (process {started.Id})");
        await hostConnection.NotifyAsync(MethodNames.START, ExtensionMessages.Start(root, options.Version, UiText.LanguageTag));
        _ = Task.Run(() => ReadUntilExitAsync(started, hostConnection));
        await options.OnStartedAsync();
    }

    public Task NotifyAsync(string method, JObject parameters)
    {
        var current = connection;
        if (current is null)
        {
            options.Log.Write($"Dropped {method}: the host is not running");
            return Task.CompletedTask;
        }

        return current.NotifyAsync(method, parameters);
    }

    public Task<JToken?> RequestAsync(string method, JObject parameters, CancellationToken cancellationToken)
    {
        var current = connection ?? throw new InvalidOperationException(ProductText.HostNotRunning);
        return current.RequestAsync(method, parameters, cancellationToken);
    }

    public void Dispose()
    {
        isDisposed = true;
        var current = connection;
        var started = process;
        connection = null;
        process = null;
        if (started is null)
        {
            return;
        }

        if (current is not null)
        {
            options.JoinableTaskFactory.Run(() => SendShutdownAsync(current));
        }

        StopProcess(started);
    }

    private async Task SendShutdownAsync(JsonLineConnection current)
    {
        try
        {
            await current.NotifyAsync(MethodNames.SHUTDOWN, ExtensionMessages.Empty()).WithTimeout(ShutdownGrace);
        }
        catch (Exception exception) when (exception is IOException or TimeoutException or ObjectDisposedException)
        {
            options.Log.Write($"Could not ask the host to shut down: {exception.Message}");
        }
    }

    private void StopProcess(Process started)
    {
        using (started)
        {
            if (started.WaitForExit((int)ShutdownGrace.TotalMilliseconds))
            {
                return;
            }

            try
            {
                started.Kill();
            }
            catch (InvalidOperationException exception)
            {
                options.Log.Write($"The host had already exited: {exception.Message}");
            }
        }
    }

    private async Task ReadUntilExitAsync(Process started, JsonLineConnection startedConnection)
    {
        try
        {
            await startedConnection.RunAsync();
        }
        catch (Exception exception) when (exception is IOException or ObjectDisposedException)
        {
            options.Log.Write($"The host's output closed: {exception.Message}");
        }

        var isCurrent = ReferenceEquals(process, started);
        if (isDisposed || !isCurrent)
        {
            return;
        }

        connection = null;
        process = null;
        started.WaitForExit();
        options.Log.Write($"The host exited with code {started.ExitCode}");
        started.Dispose();
        await RestartAsync();
    }

    private async Task RestartAsync()
    {
        if (!restartBudget.TryRestart(DateTime.UtcNow))
        {
            options.ReportProblem(Text.HostStopped(ProductText.DisplayName, RestartBudget.MAXIMUM_RESTARTS));
            return;
        }

        options.Log.Write("Restarting the host");
        await StartAsync();
    }
}
