using System.Collections.Generic;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>One list to pick from, as the host arranged it: <c>{ prompt, current, isFilterable, options }</c>.</summary>
public sealed class PickerStep(string prompt, string? current, bool isFilterable, IReadOnlyList<PickerOption> options) {
  public string Prompt { get; } = prompt;

  /// <summary>The value of the option selected when the list opens, or null.</summary>
  public string? Current { get; } = current;

  public bool IsFilterable { get; } = isFilterable;

  public IReadOnlyList<PickerOption> Options { get; } = options;

  public static PickerStep? From(JToken? step) => step is JObject json
      ? new PickerStep(
          json.Value<string>(ParameterNames.PROMPT) ?? string.Empty,
          json.Value<string>(ParameterNames.CURRENT),
          json.Value<bool?>(ParameterNames.IS_FILTERABLE) ?? false,
          PickerOption.FromStepOptions(json[ParameterNames.OPTIONS]))
      : null;

  /// <summary>
  /// The list to show once <paramref name="picked"/> is picked: the one that follows it, or this one again saying why it
  /// can't be picked. Null when it is the answer.
  /// </summary>
  public PickerStep? After(PickerOption picked) =>
      picked.IsAvailable ? picked.Next : new PickerStep(picked.Detail, picked.Value, IsFilterable, Options);
}
