using System.Globalization;

namespace CodeWalkthrough.Core.Theme;

/// <summary>An ARGB colour printed the way CSS reads it: <c>#rrggbb</c>, or <c>#rrggbbaa</c> when not opaque.</summary>
public readonly struct CssColor {
  private const byte OPAQUE = 255;
  private const string CHANNEL_FORMAT = "x2";
  private const string HEX_PREFIX = "#";

  public CssColor(byte alpha, byte red, byte green, byte blue) {
    Alpha = alpha;
    Red = red;
    Green = green;
    Blue = blue;
  }

  public byte Alpha {
    get;
  }

  public byte Red {
    get;
  }

  public byte Green {
    get;
  }

  public byte Blue {
    get;
  }

  public override string ToString() {
    var rgb = HEX_PREFIX + Channel(Red) + Channel(Green) + Channel(Blue);
    return Alpha == OPAQUE ? rgb : rgb + Channel(Alpha);
  }

  private static string Channel(byte value) => value.ToString(CHANNEL_FORMAT, CultureInfo.InvariantCulture);
}
