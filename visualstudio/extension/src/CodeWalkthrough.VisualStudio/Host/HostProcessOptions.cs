using System;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Infrastructure;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Host;

/// <summary>What <see cref="HostProcess"/> needs from the rest of the package.</summary>
internal sealed record HostProcessOptions(
    IProtocolHandler Handler,
    OutputLog Log,
    string Version,
    JoinableTaskFactory JoinableTaskFactory,
    // The solution's (or open folder's) directory, or null
    Func<Task<string?>> ReadRootAsync,
    // Runs after each start, so pages that are already open load again against the new host
    Func<Task> OnStartedAsync,
    // Tells the user something went wrong with the host
    Action<string> ReportProblem);
