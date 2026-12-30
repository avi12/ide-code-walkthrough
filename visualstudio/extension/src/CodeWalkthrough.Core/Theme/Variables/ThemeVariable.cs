using System;

namespace CodeWalkthrough.Core.Theme;

/// <summary>
/// One <c>--vscode-*</c> colour variable and the Visual Studio theme colour that stands in for it: the background half of
/// the colour's entry, or the foreground one. VS Code sets some variables only in its high-contrast themes; the pages
/// draw extra borders when they exist.
/// </summary>
public sealed record ThemeVariable(
    string Name,
    Guid Category,
    string KeyName,
    bool IsForeground = false,
    bool IsHighContrastOnly = false);
