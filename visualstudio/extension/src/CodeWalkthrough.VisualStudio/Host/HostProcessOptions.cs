using System;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Infrastructure;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>What <see cref="HostProcess"/> needs from the rest of the package.</summary>
internal sealed class HostProcessOptions(
    IProtocolHandler handler,
    OutputLog log,
    string version,
    JoinableTaskFactory joinableTaskFactory,
    Func<Task<string?>> readRootAsync,
    Func<Task> onStartedAsync,
    Action<string> reportProblem)
{
    public IProtocolHandler Handler { get; } = handler;

    public OutputLog Log { get; } = log;

    public string Version { get; } = version;

    public JoinableTaskFactory JoinableTaskFactory { get; } = joinableTaskFactory;

    /// <summary>The solution's (or open folder's) directory, or null.</summary>
    public Func<Task<string?>> ReadRootAsync { get; } = readRootAsync;

    /// <summary>Runs after each start, so pages that are already open load again against the new host.</summary>
    public Func<Task> OnStartedAsync { get; } = onStartedAsync;

    /// <summary>Tells the user something went wrong with the host.</summary>
    public Action<string> ReportProblem { get; } = reportProblem;
}
