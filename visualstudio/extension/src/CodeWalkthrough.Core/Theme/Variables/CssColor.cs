using System.Globalization;

namespace CodeWalkthrough.Core.Theme;

/// <summary>An ARGB colour printed the way CSS reads it: <c>#rrggbb</c>, or <c>#rrggbbaa</c> when not opaque.</summary>
public readonly record struct CssColor(byte Alpha, byte Red, byte Green, byte Blue) {
  private const string CHANNEL_FORMAT = "x2";

  public override string ToString() {
    var rgb = "#" + Channel(Red) + Channel(Green) + Channel(Blue);
    return Alpha == byte.MaxValue ? rgb : rgb + Channel(Alpha);
  }

  private static string Channel(byte value) => value.ToString(CHANNEL_FORMAT, CultureInfo.InvariantCulture);
}
