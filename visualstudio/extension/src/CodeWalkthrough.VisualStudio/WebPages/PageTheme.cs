using System;
using System.Windows;
using System.Windows.Media;
using CodeWalkthrough.Core.Theme;
using Microsoft.VisualStudio.PlatformUI;
using Microsoft.VisualStudio.Shell;
using DrawingColor = System.Drawing.Color;

namespace CodeWalkthrough.VisualStudio.WebPages;

/// <summary>
/// Reads the current Visual Studio theme into the pages' <c>--vscode-*</c> variables through the one table in
/// <see cref="ThemeVariableTable"/>, and raises <see cref="Changed"/> when the theme changes.
/// </summary>
internal sealed class PageTheme : IDisposable
{
    private const string DefaultEnvironmentFamily = "Segoe UI";
    private const double DefaultEnvironmentSize = 12;

    private readonly EditorFontReader editorFontReader;

    public PageTheme(EditorFontReader editorFontReader)
    {
        this.editorFontReader = editorFontReader;
        VSColorTheme.ThemeChanged += OnThemeChanged;
    }

    public event Action? Changed;

    /// <summary>The tool window background, for the WebView's own background before the page paints.</summary>
    public DrawingColor Background
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowBackgroundColorKey);
        }
    }

    /// <summary>The script that applies the current theme to a page.</summary>
    public string BuildScript()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var kind = ThemeKinds.Classify(ToCss(Background), SystemParameters.HighContrast);
        var variables = ThemeScript.Variables(kind, ReadColor, EnvironmentFont(), editorFontReader.Read());
        return ThemeScript.Build(variables, kind);
    }

    public void Dispose() => VSColorTheme.ThemeChanged -= OnThemeChanged;

    private void OnThemeChanged(ThemeChangedEventArgs e) => Changed?.Invoke();

    private static CssColor ReadColor(ThemeVariable variable)
    {
        var keyType = variable.KeyType == ThemeColorKeyType.Foreground
            ? ThemeResourceKeyType.ForegroundColor
            : ThemeResourceKeyType.BackgroundColor;
        return ToCss(VSColorTheme.GetThemedColor(new ThemeResourceKey(variable.Category, variable.KeyName, keyType)));
    }

    private static CssColor ToCss(DrawingColor color) => new(color.A, color.R, color.G, color.B);

    private static ThemeFont EnvironmentFont()
    {
        var application = Application.Current;
        var family = application?.TryFindResource(VsFonts.EnvironmentFontFamilyKey) as FontFamily;
        var size = application?.TryFindResource(VsFonts.EnvironmentFontSizeKey) as double?;
        return new ThemeFont(family?.Source ?? DefaultEnvironmentFamily, size ?? DefaultEnvironmentSize);
    }
}
