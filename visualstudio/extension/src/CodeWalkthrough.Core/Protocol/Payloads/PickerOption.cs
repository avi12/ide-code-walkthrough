using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>One choice of a picker: the value sent back and the text shown.</summary>
public sealed class PickerOption {
  private const string DETAIL_SEPARATOR = "  ";

  public PickerOption(string value, string label, string detail) {
    Value = value;
    Label = label;
    Detail = detail;
  }

  public string Value {
    get;
  }

  public string Label {
    get;
  }

  public string Detail {
    get;
  }

  public string Text => Detail.Length == 0 ? Label : Label + DETAIL_SEPARATOR + Detail;

  /// <summary>The <c>apiProviders</c> result: <c>[{ id, displayName }]</c>.</summary>
  public static IReadOnlyList<PickerOption> FromProviders(JToken? result) =>
      Items(result)
          .Select(item => new PickerOption(
              item.Value<string>(ParameterNames.ID) ?? string.Empty,
              item.Value<string>(ParameterNames.DISPLAY_NAME) ?? string.Empty,
              string.Empty))
          .Where(option => option.Value.Length > 0)
          .ToList();

  /// <summary>The <c>voices</c> result's list: <c>[{ name, displayName, locale, gender }]</c>.</summary>
  public static IReadOnlyList<PickerOption> FromVoices(JToken? result) =>
      Items(result?[ParameterNames.VOICES])
          .Select(item => new PickerOption(
              item.Value<string>(ParameterNames.NAME) ?? string.Empty,
              item.Value<string>(ParameterNames.DISPLAY_NAME) ?? string.Empty,
              string.Join(DETAIL_SEPARATOR, item.Value<string>(ParameterNames.LOCALE), item.Value<string>(ParameterNames.GENDER)).Trim()))
          .Where(option => option.Value.Length > 0)
          .ToList();

  /// <summary>The <c>voices</c> result's current voice, or null.</summary>
  public static string? CurrentVoice(JToken? result) => result?[ParameterNames.CURRENT]?.Type == JTokenType.String
      ? result[ParameterNames.CURRENT]!.Value<string>()
      : null;

  /// <summary>Whether <paramref name="filter"/> is empty or appears in the option's text, ignoring case.</summary>
  public bool Matches(string filter) =>
      filter.Length == 0 || Text.IndexOf(filter, System.StringComparison.OrdinalIgnoreCase) >= 0;

  private static IEnumerable<JObject> Items(JToken? token) =>
      token is JArray array ? array.OfType<JObject>() : [];
}
