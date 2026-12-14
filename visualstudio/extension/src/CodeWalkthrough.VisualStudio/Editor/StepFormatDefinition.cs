using System.ComponentModel.Composition;
using System.Windows.Media;
using Microsoft.VisualStudio.Text.Classification;
using Microsoft.VisualStudio.Utilities;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>The step's whole-line background, like VS Code's range highlight; editable in Fonts and Colors.</summary>
[Export(typeof(EditorFormatDefinition))]
[Name(HighlightFormatNames.Step)]
[UserVisible(true)]
internal sealed class StepFormatDefinition : EditorFormatDefinition
{
    private const byte Alpha = 0x2e;
    private const byte Red = 0x37;
    private const byte Green = 0x94;
    private const byte Blue = 0xff;

    public StepFormatDefinition()
    {
        DisplayName = HighlightFormatNames.StepDisplayName;
        BackgroundColor = Color.FromArgb(Alpha, Red, Green, Blue);
        ForegroundCustomizable = false;
    }
}
