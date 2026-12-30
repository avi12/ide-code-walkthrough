using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>Reads and writes one JSON line, leaving date-like strings as strings.</summary>
public static class JsonLine {
  /// <summary>Without the default settings, which every extension of the Visual Studio process shares and can change.</summary>
  private static readonly JsonSerializer Serializer = JsonSerializer.Create();

  /// <summary>The one JSON value of <paramref name="text"/>; null when it holds anything else.</summary>
  public static JToken? Parse(string text) {
    using var reader = new JsonTextReader(new StringReader(text)) { DateParseHandling = DateParseHandling.None };
    try {
      var token = JToken.ReadFrom(reader);
      return reader.Read() ? null : token;
    } catch (JsonReaderException) {
      return null;
    }
  }

  public static string Print(JToken token) => token.ToString(Formatting.None);

  /// <summary>The payload <paramref name="token"/> spells in camel case; null when it is not an object.</summary>
  public static TPayload? Read<TPayload>(JToken? token) where TPayload : class =>
      token is JObject json ? json.ToObject<TPayload>(Serializer) : null;

  /// <summary>The members of <paramref name="value"/>, as they are spelled.</summary>
  public static JObject Write(object value) => JObject.FromObject(value, Serializer);
}
