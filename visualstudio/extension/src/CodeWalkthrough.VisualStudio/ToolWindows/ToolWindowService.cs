using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using Microsoft.VisualStudio.Imaging;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>Shows the page tool windows and puts info bars on the Chat window.</summary>
internal sealed class ToolWindowService
{
    private const int SingleInstance = 0;
    private const bool IsCloseButtonVisible = true;

    private readonly AsyncPackage package;

    public ToolWindowService(AsyncPackage package)
    {
        this.package = package;
    }

    public async Task ShowAsync(PageName page, bool isFocused)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var pane = await package.ShowToolWindowAsync(ToolWindowTypes.Of(page), SingleInstance, true, package.DisposalToken);
        if (isFocused && pane is PageToolWindow pageWindow)
        {
            pageWindow.View?.FocusPage();
        }
    }

    public async Task ShowWarningAsync(string message)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var pane = await package.FindToolWindowAsync(ToolWindowTypes.Of(PageName.Chat), SingleInstance, true, package.DisposalToken);
        if (pane is null)
        {
            return;
        }

        pane.AddInfoBar(new InfoBarModel(message, KnownMonikers.StatusWarning, IsCloseButtonVisible));
        if (pane.Frame is IVsWindowFrame frame)
        {
            Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(frame.ShowNoActivate());
        }
    }
}
