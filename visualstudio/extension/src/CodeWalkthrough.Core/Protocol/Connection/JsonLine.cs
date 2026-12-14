using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>Parses and prints one JSON line, leaving date-like strings as strings.</summary>
public static class JsonLine {
  public static bool TryParse(string text, out JToken? token) {
    token = null;
    using var reader = new JsonTextReader(new StringReader(text)) { DateParseHandling = DateParseHandling.None };
    try {
      token = JToken.ReadFrom(reader);
      return !reader.Read();
    } catch (JsonReaderException) {
      token = null;
      return false;
    }
  }

  public static string Print(JToken token) => token.ToString(Formatting.None);
}
