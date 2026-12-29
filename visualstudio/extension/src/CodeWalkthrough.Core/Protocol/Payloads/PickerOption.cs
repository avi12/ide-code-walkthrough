using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>
/// One choice of a picker: the value sent back, the text shown, and the list that follows it (null when picking it is
/// the answer). One that is not available is only shown: its detail says why.
/// </summary>
public sealed class PickerOption(string value, string label, string detail, bool isAvailable = true, PickerStep? next = null) {
  private const string DETAIL_SEPARATOR = "  ";

  public string Value { get; } = value;

  public string Label { get; } = label;

  public string Detail { get; } = detail;

  public bool IsAvailable { get; } = isAvailable;

  public PickerStep? Next { get; } = next;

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

  /// <summary>A step's options: <c>[{ value, label, detail, isAvailable, next }]</c>.</summary>
  public static IReadOnlyList<PickerOption> FromStepOptions(JToken? options) =>
      Items(options)
          .Select(item => new PickerOption(
              item.Value<string>(ParameterNames.VALUE) ?? string.Empty,
              item.Value<string>(ParameterNames.LABEL) ?? string.Empty,
              item.Value<string>(ParameterNames.DETAIL) ?? string.Empty,
              item.Value<bool?>(ParameterNames.IS_AVAILABLE) ?? false,
              PickerStep.From(item[ParameterNames.NEXT])))
          .Where(option => option.Value.Length > 0)
          .ToList();

  /// <summary>Whether <paramref name="filter"/> is empty or appears in the option's text, ignoring case.</summary>
  public bool Matches(string filter) =>
      filter.Length == 0 || Text.IndexOf(filter, System.StringComparison.OrdinalIgnoreCase) >= 0;

  private static IEnumerable<JObject> Items(JToken? token) =>
      token is JArray array ? array.OfType<JObject>() : [];
}
