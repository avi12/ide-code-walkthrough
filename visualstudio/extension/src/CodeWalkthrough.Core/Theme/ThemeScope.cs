namespace CodeWalkthrough.Core.Theme;

/// <summary>VS Code sets some variables only in its high-contrast themes; the pages draw extra borders when they exist.</summary>
public enum ThemeScope {
  Always,
  HighContrastOnly
}
