using System.ComponentModel.Composition;
using Microsoft.VisualStudio.Text.Classification;
using Microsoft.VisualStudio.Text.Editor;
using Microsoft.VisualStudio.Utilities;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>
/// Gives every document view a <see cref="HighlightAdornment"/> on its own layer under the text
/// (microsoft/VSSDK-Extensibility-Samples, TextAdornment / Highlight_Line_Sample).
/// </summary>
[Export(typeof(IWpfTextViewCreationListener))]
[ContentType(HighlightFormatNames.TextContentType)]
[TextViewRole(PredefinedTextViewRoles.Document)]
internal sealed class HighlightAdornmentFactory : IWpfTextViewCreationListener
{
    [Export(typeof(AdornmentLayerDefinition))]
    [Name(HighlightFormatNames.Layer)]
    [Order(After = PredefinedAdornmentLayers.Selection, Before = PredefinedAdornmentLayers.Text)]
    public AdornmentLayerDefinition? LayerDefinition { get; set; }

    [Import]
    public HighlightStore Store { get; set; } = null!;

    [Import]
    public IEditorFormatMapService FormatMapService { get; set; } = null!;

    public void TextViewCreated(IWpfTextView textView) =>
        HighlightAdornment.Attach(textView, Store, FormatMapService.GetEditorFormatMap(textView));
}
