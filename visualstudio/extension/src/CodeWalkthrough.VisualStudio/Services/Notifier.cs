using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.ToolWindows;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary><c>notify</c>: a warning becomes an info bar on the Chat window, information goes to the status bar.</summary>
internal sealed class Notifier
{
    private readonly AsyncPackage package;
    private readonly IVsStatusbar statusBar;
    private readonly ToolWindowService toolWindows;
    private readonly OutputLog log;

    public Notifier(AsyncPackage package, IVsStatusbar statusBar, ToolWindowService toolWindows, OutputLog log)
    {
        this.package = package;
        this.statusBar = statusBar;
        this.toolWindows = toolWindows;
        this.log = log;
    }

    public async Task ShowAsync(Notification notification)
    {
        log.Write(notification.Message);
        if (notification.Level == NotifyLevel.Warn)
        {
            await toolWindows.ShowWarningAsync(notification.Message);
            return;
        }

        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(statusBar.SetText(notification.Message));
    }
}
