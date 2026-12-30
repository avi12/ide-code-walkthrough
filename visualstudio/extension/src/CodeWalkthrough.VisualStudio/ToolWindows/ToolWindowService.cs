using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using Microsoft.VisualStudio.Imaging;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace CodeWalkthrough.VisualStudio.ToolWindows;

/// <summary>Shows the page tool windows and puts info bars on the Chat window.</summary>
internal sealed class ToolWindowService(AsyncPackage package)
{
    private const int SingleInstance = 0;
    private const bool IsCloseButtonVisible = true;

    public async Task ShowAsync(PageName page, bool isFocused)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var pane = await package.ShowToolWindowAsync(ToolWindowTypes.Of(page), SingleInstance, true, package.DisposalToken);
        if (isFocused && pane is PageToolWindow pageWindow)
        {
            pageWindow.View?.FocusPage();
        }
    }

    public Task ShowWarningAsync(string message) =>
        ShowInfoBarAsync(new InfoBarModel(message, KnownMonikers.StatusWarning, IsCloseButtonVisible));

    public async Task<bool> OfferAsync(string message, string action)
    {
        var infoBar = new InfoBarModel(message, [new InfoBarButton(action)], KnownMonikers.StatusWarning, IsCloseButtonVisible);
        var pane = await ShowInfoBarAsync(infoBar);
        if (pane is null)
        {
            return false;
        }

        var answer = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        void OnPressed(object sender, InfoBarActionItemEventArgs pressed) => Answer(pressed, isTaken: true);
        void OnClosed(object sender, InfoBarEventArgs closed) => Answer(closed, isTaken: false);
        void Answer(InfoBarEventArgs about, bool isTaken)
        {
            if (about.InfoBarModel == infoBar)
            {
                answer.TrySetResult(isTaken);
            }
        }

        pane.InfoBarActionItemClicked += OnPressed;
        pane.InfoBarClosed += OnClosed;
        var isOfferTaken = await answer.Task;
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        pane.InfoBarActionItemClicked -= OnPressed;
        pane.InfoBarClosed -= OnClosed;
        pane.RemoveInfoBar(infoBar);
        return isOfferTaken;
    }

    /// <summary>The Chat window the info bar is on; null when there is none.</summary>
    private async Task<ToolWindowPane?> ShowInfoBarAsync(InfoBarModel infoBar)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var pane = await package.FindToolWindowAsync(ToolWindowTypes.Of(PageName.Chat), SingleInstance, true, package.DisposalToken);
        if (pane is null)
        {
            return null;
        }

        pane.AddInfoBar(infoBar);
        if (pane.Frame is IVsWindowFrame frame)
        {
            Microsoft.VisualStudio.ErrorHandler.ThrowOnFailure(frame.ShowNoActivate());
        }

        return pane;
    }
}
