using System;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Infrastructure;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>What <see cref="HostProcess"/> needs from the rest of the package.</summary>
internal sealed class HostProcessOptions
{
    public HostProcessOptions(
        IProtocolHandler handler,
        OutputLog log,
        string version,
        JoinableTaskFactory joinableTaskFactory,
        Func<Task<string?>> readRootAsync,
        Func<Task> onStartedAsync,
        Action<string> reportProblem)
    {
        Handler = handler;
        Log = log;
        Version = version;
        JoinableTaskFactory = joinableTaskFactory;
        ReadRootAsync = readRootAsync;
        OnStartedAsync = onStartedAsync;
        ReportProblem = reportProblem;
    }

    public IProtocolHandler Handler { get; }

    public OutputLog Log { get; }

    public string Version { get; }

    public JoinableTaskFactory JoinableTaskFactory { get; }

    /// <summary>The solution's (or open folder's) directory, or null.</summary>
    public Func<Task<string?>> ReadRootAsync { get; }

    /// <summary>Runs after each start, so pages that are already open load again against the new host.</summary>
    public Func<Task> OnStartedAsync { get; }

    /// <summary>Tells the user something went wrong with the host.</summary>
    public Action<string> ReportProblem { get; }
}
