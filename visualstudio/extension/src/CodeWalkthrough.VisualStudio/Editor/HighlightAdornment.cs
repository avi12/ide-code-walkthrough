using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Selection;
using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.Text.Classification;
using Microsoft.VisualStudio.Text.Editor;
using Microsoft.VisualStudio.Text.Formatting;

namespace CodeWalkthrough.VisualStudio.Editor;

/// <summary>Paints the step's and the sentence's lines across the whole viewport width in one editor view.</summary>
internal sealed class HighlightAdornment
{
    private readonly IWpfTextView view;
    private readonly HighlightStore store;
    private readonly IEditorFormatMap formatMap;
    private readonly IAdornmentLayer layer;

    private HighlightAdornment(IWpfTextView view, HighlightStore store, IEditorFormatMap formatMap)
    {
        this.view = view;
        this.store = store;
        this.formatMap = formatMap;
        layer = view.GetAdornmentLayer(HighlightFormatNames.Layer);
    }

    public static void Attach(IWpfTextView view, HighlightStore store, IEditorFormatMap formatMap)
    {
        var adornment = new HighlightAdornment(view, store, formatMap);
        view.LayoutChanged += adornment.OnLayoutChanged;
        store.Changed += adornment.OnChanged;
        formatMap.FormatMappingChanged += adornment.OnFormatMappingChanged;
        view.Closed += adornment.OnClosed;
    }

    private void OnLayoutChanged(object sender, TextViewLayoutChangedEventArgs e) => Redraw();

    private void OnChanged(object sender, EventArgs e) => Redraw();

    private void OnFormatMappingChanged(object sender, FormatItemsEventArgs e) => Redraw();

    private void OnClosed(object sender, EventArgs e)
    {
        view.LayoutChanged -= OnLayoutChanged;
        store.Changed -= OnChanged;
        formatMap.FormatMappingChanged -= OnFormatMappingChanged;
        view.Closed -= OnClosed;
    }

    private void Redraw()
    {
        layer.RemoveAllAdornments();
        var isLitFile = PathFormat.AreSame(DocumentPath.Of(view), store.File);
        if (!isLitFile || view.InLayout || view.IsClosed)
        {
            return;
        }

        var stepBrush = BrushOf(HighlightFormatNames.Step);
        var focusBrush = BrushOf(HighlightFormatNames.Focus);
        foreach (var line in view.TextViewLines)
        {
            var lineNumber = view.TextSnapshot.GetLineNumberFromPosition(line.Start.Position);
            Paint(line, lineNumber, store.Step, stepBrush);
            Paint(line, lineNumber, store.Focus, focusBrush);
        }
    }

    private void Paint(ITextViewLine line, int lineNumber, LineSpan? span, Brush? brush)
    {
        if (span is null || brush is null || !span.Contains(lineNumber))
        {
            return;
        }

        var band = new Rectangle
        {
            Width = view.ViewportWidth,
            Height = line.Height,
            Fill = brush,
            IsHitTestVisible = false
        };
        Canvas.SetLeft(band, view.ViewportLeft);
        Canvas.SetTop(band, line.Top);
        layer.AddAdornment(AdornmentPositioningBehavior.TextRelative, line.Extent, null, band, null);
    }

    private Brush? BrushOf(string formatName)
    {
        var properties = formatMap.GetProperties(formatName);
        if (properties[EditorFormatDefinition.BackgroundBrushId] is Brush brush)
        {
            return brush;
        }

        return properties[EditorFormatDefinition.BackgroundColorId] is Color color ? new SolidColorBrush(color) : null;
    }
}
