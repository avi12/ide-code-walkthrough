using System.Collections.Generic;

namespace CodeWalkthrough.Core.Theme;

/// <summary>Picks the <see cref="ThemeKind"/> from the tool window background, and names its body class.</summary>
public static class ThemeKinds {
  private const string LIGHT_CLASS = "vscode-light";
  private const string DARK_CLASS = "vscode-dark";
  private const string HIGH_CONTRAST_CLASS = "vscode-high-contrast";

  private const double DARK_LUMINANCE_LIMIT = 0.5;
  private const double RED_WEIGHT = 0.2126;
  private const double GREEN_WEIGHT = 0.7152;
  private const double BLUE_WEIGHT = 0.0722;
  private const double CHANNEL_MAXIMUM = 255.0;

  public static IReadOnlyList<string> AllClasses { get; } = new[] { LIGHT_CLASS, DARK_CLASS, HIGH_CONTRAST_CLASS };

  public static ThemeKind Classify(CssColor background, bool isHighContrast) {
    if (isHighContrast) {
      return ThemeKind.HighContrast;
    }

    var luminance = ((RED_WEIGHT * background.Red) + (GREEN_WEIGHT * background.Green) + (BLUE_WEIGHT * background.Blue))
        / CHANNEL_MAXIMUM;
    return luminance < DARK_LUMINANCE_LIMIT ? ThemeKind.Dark : ThemeKind.Light;
  }

  public static string BodyClass(ThemeKind kind) => kind switch {
    ThemeKind.Light => LIGHT_CLASS,
    ThemeKind.Dark => DARK_CLASS,
    _ => HIGH_CONTRAST_CLASS
  };
}
