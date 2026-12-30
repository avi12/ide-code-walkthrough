using System;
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
  public static IReadOnlyList<PickerOption> FromProviders(JToken result) => [
    .. result
        .Select(provider => new PickerOption(
            provider.Value<string>(ParameterNames.ID) ?? string.Empty,
            provider.Value<string>(ParameterNames.DISPLAY_NAME) ?? string.Empty,
            string.Empty))
        .Where(option => option.Value.Length > 0)
  ];

  /// <summary>Whether <paramref name="filter"/> is empty or appears in the option's text, ignoring case.</summary>
  public bool Matches(string filter) => Text.IndexOf(filter, StringComparison.OrdinalIgnoreCase) >= 0;
}
