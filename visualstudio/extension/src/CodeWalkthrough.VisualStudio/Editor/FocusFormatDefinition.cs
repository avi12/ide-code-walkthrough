using System.ComponentModel.Composition;
using System.Windows.Media;
using Microsoft.VisualStudio.Text.Classification;
using Microsoft.VisualStudio.Utilities;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The narrated sentence's lines, on top of the step, like a find match; editable in Fonts and Colors.</summary>
[Export(typeof(EditorFormatDefinition))]
[Name(HighlightFormatNames.Focus)]
[UserVisible(true)]
internal sealed class FocusFormatDefinition : EditorFormatDefinition
{
    private const byte Alpha = 0x55;
    private const byte Red = 0xea;
    private const byte Green = 0x5c;
    private const byte Blue = 0x00;

    public FocusFormatDefinition()
    {
        DisplayName = HighlightFormatNames.FocusDisplayName;
        BackgroundColor = Color.FromArgb(Alpha, Red, Green, Blue);
        ForegroundCustomizable = false;
    }
}
