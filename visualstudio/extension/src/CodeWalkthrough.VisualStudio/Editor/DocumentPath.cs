using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.Text.Editor;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The file behind an editor view, or null for a view with no file.</summary>
internal static class DocumentPath
{
    public static string? Of(ITextView view)
    {
        var hasDocument = view.TextDataModel.DocumentBuffer.Properties.TryGetProperty(typeof(ITextDocument), out ITextDocument document);
        return hasDocument ? document.FilePath : null;
    }
}
