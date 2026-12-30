using System.Collections.Generic;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>
/// One list to pick from, as the host arranged it. <c>Current</c> is the value of the option selected when it opens, or
/// null.
/// </summary>
public sealed record PickerStep(string Prompt, string? Current, bool IsFilterable, IReadOnlyList<PickerOption> Options) {
  /// <summary>
  /// The list to show once <paramref name="picked"/> is picked: the one that follows it, or this one again saying why it
  /// can't be picked. Null when it is the answer.
  /// </summary>
  public PickerStep? After(PickerOption picked) =>
      picked.IsAvailable ? picked.Next : this with {
        Prompt = picked.Detail,
        Current = picked.Value
      };
}
