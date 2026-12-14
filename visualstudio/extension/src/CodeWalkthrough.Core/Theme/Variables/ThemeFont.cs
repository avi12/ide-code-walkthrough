using System.Globalization;

namespace CodeWalkthrough.Core.Theme;

/// <summary>A font as the pages read it: a CSS family list and a size in CSS pixels.</summary>
public sealed class ThemeFont {
  private const string PIXEL_UNIT = "px";
  private const string SIZE_FORMAT = "0.##";
  private const string QUOTE = "'";

  public ThemeFont(string family, double size) {
    Family = family;
    Size = size;
  }

  public string Family {
    get;
  }

  public double Size {
    get;
  }

  public string CssFamily(string fallback) => QUOTE + Family.Replace(QUOTE, string.Empty) + QUOTE + ", " + fallback;

  public string CssSize() => Size.ToString(SIZE_FORMAT, CultureInfo.InvariantCulture) + PIXEL_UNIT;
}
