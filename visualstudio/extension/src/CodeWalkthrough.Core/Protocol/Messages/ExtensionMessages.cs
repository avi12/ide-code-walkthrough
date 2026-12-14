using CodeWalkthrough.Core.Selection;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of every message the extension sends to the host.</summary>
public static class ExtensionMessages {
  public static JObject Start(string? root, string version, string locale) =>
      new() {
        [ParameterNames.ROOT] = root,
        [ParameterNames.VERSION] = version,
        [ParameterNames.LOCALE] = locale
      };

  public static JObject RootChanged(string? root) => new() { [ParameterNames.ROOT] = root };

  public static JObject PageReady(PageName page) => new() { [ParameterNames.PAGE] = PageNames.ToWire(page) };

  public static JObject PageMessage(PageName page, JToken message) =>
      new() {
        [ParameterNames.PAGE] = PageNames.ToWire(page),
        [ParameterNames.MESSAGE] = message
      };

  public static JObject Ask(AskSelection? selection) =>
      new() {
        [ParameterNames.SELECTION] = selection is null ? JValue.CreateNull() : selection.ToJson()
      };

  public static JObject Command(string name) => new() { [ParameterNames.NAME] = name };

  public static JObject Empty() => [];

  public static JObject ApiKeySet(string provider, string key) =>
      new() {
        [ParameterNames.PROVIDER] = provider,
        [ParameterNames.KEY] = key
      };

  public static JObject ApiKeyClear(string provider) => new() { [ParameterNames.PROVIDER] = provider };

  public static JObject VoiceChoose(string voice) => new() { [ParameterNames.VOICE] = voice };

  public static JObject ReplyToStep(string text) => new() { [ParameterNames.TEXT] = text };
}
