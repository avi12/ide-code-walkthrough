using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.VisualStudio.Infrastructure;
using CodeWalkthrough.VisualStudio.ToolWindows;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary>
/// <c>notify</c>: a warning becomes an info bar on the Chat window, information goes to the status bar. <c>offer</c>: an info
/// bar with a button.
/// </summary>
internal sealed class Notifier(AsyncPackage package, IVsStatusbar statusBar, ToolWindowService toolWindows, OutputLog log)
{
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

    /// <summary>Whether the user pressed the button; answered once they did, or closed the info bar.</summary>
    public Task<bool> OfferAsync(string message, string action)
    {
        log.Write(message);
        return toolWindows.OfferAsync(message, action);
    }
}
