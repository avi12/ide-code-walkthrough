using CodeWalkthrough.Core.Selection;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of every message the extension sends to the host.</summary>
public static class ExtensionMessages {
  public static JObject Start(string? root, string version, string locale) => JsonLine.Write(new { root, version, locale });

  public static JObject RootChanged(string? root) => JsonLine.Write(new { root });

  public static JObject PageReady(PageName page) => JsonLine.Write(new { page = PageNames.ToWire(page) });

  public static JObject PageMessage(PageName page, JToken message) =>
      JsonLine.Write(new {
        page = PageNames.ToWire(page),
        message
      });

  public static JObject Ask(EditorSelection? selection) => JsonLine.Write(new { selection = selection?.ToJson() });

  public static JObject Command(string name) => JsonLine.Write(new { name });

  public static JObject ApiKeySet(string provider, string key) => JsonLine.Write(new { provider, key });

  public static JObject ApiKeyClear(string provider) => JsonLine.Write(new { provider });

  public static JObject VoiceChoose(string voice) => JsonLine.Write(new { voice });

  public static JObject ReplyToStep(string text) => JsonLine.Write(new { text });
}
