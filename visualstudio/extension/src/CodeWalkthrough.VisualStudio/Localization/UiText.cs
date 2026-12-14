using System.Globalization;
using System.Windows;

namespace CodeWalkthrough.VisualStudio.Localization;

/// <summary>
/// Reads the extension's strings (<see cref="TextTable"/>, generated from the shared catalog) in the language Visual
/// Studio shows its own UI in, which <see cref="Text"/> names by key. They are compiled in, not satellite assemblies:
/// those need <c>al.exe</c> from the .NET Framework SDK, which the Build Tools the README asks for do not carry.
/// </summary>
internal static class UiText
{
    private const string DefaultLanguage = "en";
    private static CultureInfo? captured;

    /// <summary>Visual Studio's UI language: the one captured on the UI thread, else the thread's.</summary>
    public static CultureInfo Culture => captured ?? CultureInfo.CurrentUICulture;

    /// <summary>The language as a BCP 47 tag (<c>he-IL</c>), <c>en</c> for the invariant culture.</summary>
    public static string LanguageTag => Culture.Name.Length == 0 ? DefaultLanguage : Culture.Name;

    public static bool IsRightToLeft => Culture.TextInfo.IsRightToLeft;

    /// <summary>The flow direction a window of this language takes.</summary>
    public static FlowDirection FlowDirection => IsRightToLeft ? FlowDirection.RightToLeft : FlowDirection.LeftToRight;

    /// <summary>
    /// Remembers the culture of the UI thread: a pool thread's own culture is Windows', which can differ from the one
    /// Visual Studio was started in. Called once, on the UI thread, before anything is shown.
    /// </summary>
    public static void CaptureFromUiThread() => captured = CultureInfo.CurrentUICulture;

    /// <summary>The text of a key in the UI language, in English when that language has none, empty for an unknown key.</summary>
    public static string Get(string key)
    {
        var language = Culture.TwoLetterISOLanguageName;
        if (TextTable.ByLanguage.TryGetValue(language, out var table) && table.TryGetValue(key, out var text))
        {
            return text;
        }

        return TextTable.ByLanguage[DefaultLanguage].TryGetValue(key, out var fallback) ? fallback : string.Empty;
    }

    public static string Format(string key, params object[] arguments) =>
        string.Format(Culture, Get(key), arguments);
}
