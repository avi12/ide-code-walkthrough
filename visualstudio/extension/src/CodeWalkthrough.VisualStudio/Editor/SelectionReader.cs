using CodeWalkthrough.Core.Selection;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>Reads the active editor's selection for the <c>ask</c> notification.</summary>
internal sealed class SelectionReader
{
    private const int MustHaveFocus = 0;

    private readonly EditorServices services;

    public SelectionReader(EditorServices services)
    {
        this.services = services;
    }

    public AskSelection? Read()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var isFound = ErrorHandler.Succeeded(services.TextManager.GetActiveView(MustHaveFocus, null, out var textView));
        var view = isFound && textView is not null ? services.Adapters.GetWpfTextView(textView) : null;
        if (view is null)
        {
            return null;
        }

        var span = view.Selection.StreamSelectionSpan.SnapshotSpan;
        var startLine = span.Start.GetContainingLine();
        var endLine = span.End.GetContainingLine();
        return AskSelection.From(new EditorSelection(
            DocumentPath.Of(view),
            span.Start.Position,
            span.End.Position,
            startLine.LineNumber,
            endLine.LineNumber,
            span.End.Position - endLine.Start.Position));
    }
}
