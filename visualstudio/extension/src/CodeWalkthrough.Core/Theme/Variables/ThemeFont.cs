using System.Globalization;

namespace CodeWalkthrough.Core.Theme;

/// <summary>A font as the pages read it: a CSS family list and a size in CSS pixels.</summary>
public sealed class ThemeFont(string family, double size) {
  private const string PIXEL_UNIT = "px";
  private const string SIZE_FORMAT = "0.##";
  private const string QUOTE = "'";

  public string CssFamily(string fallback) => QUOTE + family.Replace(QUOTE, string.Empty) + QUOTE + ", " + fallback;

  public string CssSize() => size.ToString(SIZE_FORMAT, CultureInfo.InvariantCulture) + PIXEL_UNIT;
}
