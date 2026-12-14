using System;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Protocol;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.Text.Editor;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>
/// <c>editor/show</c> and <c>editor/clear</c>: opens the file as a preview tab without taking focus from a tool window,
/// lights its lines through the <see cref="HighlightStore"/> and scrolls the target lines into view.
/// </summary>
internal sealed class EditorPresenter
{
    private const int TopOffset = 0;

    private readonly AsyncPackage package;
    private readonly HighlightStore store;
    private readonly EditorServices services;

    public EditorPresenter(AsyncPackage package, HighlightStore store, EditorServices services)
    {
        this.package = package;
        this.store = store;
        this.services = services;
    }

    public async Task ShowAsync(EditorShowRequest request)
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        var previousToolWindow = ActiveToolWindow();
        var frame = OpenAsPreview(request.File);
        if (frame is null)
        {
            return;
        }

        if (previousToolWindow is not null)
        {
            ErrorHandler.ThrowOnFailure(previousToolWindow.Show());
        }

        store.Show(request.File, request.Step, request.Focus);
        var textView = VsShellUtilities.GetTextView(frame);
        var wpfView = textView is null ? null : services.Adapters.GetWpfTextView(textView);
        if (wpfView is not null && request.Target is not null)
        {
            Reveal(wpfView, request.Target, request.Reveal);
        }
    }

    public async Task ClearAsync()
    {
        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        store.Clear();
    }

    private IVsWindowFrame? OpenAsPreview(string file)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        using var previewScope = new NewDocumentStateScope(
            __VSNEWDOCUMENTSTATE.NDS_Provisional,
            VSConstants.NewDocumentStateReason.Navigation);
        var logicalView = VSConstants.LOGVIEWID.TextView_guid;
        var result = services.OpenDocument.OpenDocumentViaProject(file, ref logicalView, out _, out _, out _, out var frame);
        if (ErrorHandler.Failed(result) || frame is null)
        {
            return null;
        }

        ErrorHandler.ThrowOnFailure(frame.ShowNoActivate());
        return frame;
    }

    /// <summary>The active tool window, given its focus back after the document opens; a document is never.</summary>
    private IVsWindowFrame? ActiveToolWindow()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var element = (uint)VSConstants.VSSELELEMID.SEID_WindowFrame;
        if (ErrorHandler.Failed(services.MonitorSelection.GetCurrentElementValue(element, out var value)) || value is not IVsWindowFrame frame)
        {
            return null;
        }

        var isRead = ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_Type, out var type));
        var isToolWindow = isRead && type is int kind && kind == (int)__WindowFrameTypeFlags.WINDOWFRAMETYPE_Tool;
        return isToolWindow ? frame : null;
    }

    private static void Reveal(IWpfTextView view, LineSpan target, RevealMode reveal)
    {
        var snapshot = view.TextSnapshot;
        var lastLine = snapshot.LineCount - 1;
        var startLine = snapshot.GetLineFromLineNumber(Math.Min(target.StartLine, lastLine));
        var endLine = snapshot.GetLineFromLineNumber(Math.Min(target.EndLine, lastLine));
        if (reveal == RevealMode.Top)
        {
            view.DisplayTextLineContainingBufferPosition(startLine.Start, TopOffset, ViewRelativePosition.Top);
            return;
        }

        view.ViewScroller.EnsureSpanVisible(
            new SnapshotSpan(startLine.Start, endLine.End),
            EnsureSpanVisibleOptions.AlwaysCenter);
    }
}
