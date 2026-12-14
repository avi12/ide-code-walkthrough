using System;
using System.Threading.Tasks;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Threading;

namespace CodeWalkthrough.VisualStudio.Infrastructure;

/// <summary>The "Code Walkthrough" Output pane: the host's stderr and the extension's own diagnostics.</summary>
internal sealed class OutputLog
{
    private const int IsVisible = 1;
    private const int IsClearedWithSolution = 0;
    private const string FaultEventName = "CodeWalkthrough/OutputLog";

    private readonly IVsOutputWindowPane pane;
    private readonly JoinableTaskFactory joinableTaskFactory;

    private OutputLog(IVsOutputWindowPane pane, JoinableTaskFactory joinableTaskFactory)
    {
        this.pane = pane;
        this.joinableTaskFactory = joinableTaskFactory;
    }

    public static async Task<OutputLog> CreateAsync(AsyncPackage package)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var window = await package.GetServiceAsync(typeof(SVsOutputWindow)) as IVsOutputWindow
            ?? throw new InvalidOperationException("The Output window service is missing");
        var paneGuid = PackageGuids.OutputPane;
        Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(
            window.CreatePane(ref paneGuid, ProductText.DisplayName, IsVisible, IsClearedWithSolution));
        Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(window.GetPane(ref paneGuid, out var pane));
        return new OutputLog(pane, package.JoinableTaskFactory);
    }

    /// <summary>Writes from any thread; the pane itself is written on the UI thread.</summary>
    public void Write(string line) =>
        joinableTaskFactory.RunAsync(async () =>
        {
            await joinableTaskFactory.SwitchToMainThreadAsync();
            Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(pane.OutputStringThreadSafe(line + Environment.NewLine));
        }).FileAndForget(FaultEventName);
}
